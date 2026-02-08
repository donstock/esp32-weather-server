const express = require('express');
const axios = require('axios');
const cors = require('cors');
const app = express();

app.use(cors());
app.use(express.json());

// Almacenamiento en memoria de eventos de presencia
let presenceEvents = [];
const MAX_EVENTS = 100;

// Ruta principal - verificar que el servidor está funcionando
app.get('/', (req, res) => {
  res.json({ 
    status: 'online',
    message: 'Servidor ESP32 activo',
    timestamp: new Date().toISOString(),
    endpoints: {
      weather: '/weather/valencia',
      presence: {
        post: '/presence',
        get: '/presence/events',
        last: '/presence/last'
      }
    }
  });
});

// Obtener datos meteorológicos de Valencia
app.get('/weather/valencia', async (req, res) => {
  try {
    console.log('📡 Solicitando datos meteorológicos...');
    
    // Open-Meteo API (gratis, sin API key)
    const response = await axios.get(
      'https://api.open-meteo.com/v1/forecast?latitude=39.47&longitude=-0.38&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Europe/Madrid&forecast_days=3'
    );
    
    const current = response.data.current;
    const daily = response.data.daily;
    
    // Códigos meteorológicos WMO
    const weatherDescriptions = {
      0: 'Despejado',
      1: 'Princ.despej',
      2: 'Parc.nublado',
      3: 'Nublado',
      45: 'Niebla',
      48: 'Niebla escar',
      51: 'Llovizna lig',
      53: 'Llovizna mod',
      55: 'Llovizna int',
      61: 'Lluvia lig',
      63: 'Lluvia mod',
      65: 'Lluvia int',
      71: 'Nevada lig',
      73: 'Nevada mod',
      75: 'Nevada int',
      77: 'Granizo',
      80: 'Chubascos lg',
      81: 'Chubascos md',
      82: 'Chubascos vl',
      85: 'Nevadas lig',
      86: 'Nevadas int',
      95: 'Tormenta',
      96: 'Torm+granizo',
      99: 'Torm+gran.int'
    };
    
    // Determinar si hay alerta meteorológica
    let alerta = false;
    let mensajeAlerta = '';
    
    if (current.weather_code >= 61 && current.weather_code <= 65) {
      alerta = true;
      mensajeAlerta = 'Alerta:Lluvia';
    } else if (current.weather_code >= 95) {
      alerta = true;
      mensajeAlerta = 'Alerta:Tormenta';
    } else if (current.weather_code >= 71 && current.weather_code <= 77) {
      alerta = true;
      mensajeAlerta = 'Alerta:Nieve';
    } else if (current.wind_speed_10m > 40) {
      alerta = true;
      mensajeAlerta = 'Alerta:Viento';
    } else if (current.temperature_2m > 35) {
      alerta = true;
      mensajeAlerta = 'Alerta:Calor';
    } else if (current.temperature_2m < 0) {
      alerta = true;
      mensajeAlerta = 'Alerta:Frio';
    }
    
    const weatherData = {
      temperatura_actual: Math.round(current.temperature_2m * 10) / 10,
      descripcion: weatherDescriptions[current.weather_code] || 'Desconocido',
      codigo_tiempo: current.weather_code,
      humedad: Math.round(current.relative_humidity_2m),
      viento: Math.round(current.wind_speed_10m * 10) / 10,
      alerta: alerta,
      mensaje_alerta: mensajeAlerta,
      prevision: {
        hoy: {
          maxima: Math.round(daily.temperature_2m_max[0] * 10) / 10,
          minima: Math.round(daily.temperature_2m_min[0] * 10) / 10,
          prob_lluvia: daily.precipitation_probability_max[0] || 0
        },
        manana: {
          maxima: Math.round(daily.temperature_2m_max[1] * 10) / 10,
          minima: Math.round(daily.temperature_2m_min[1] * 10) / 10,
          prob_lluvia: daily.precipitation_probability_max[1] || 0
        }
      },
      timestamp: new Date().toISOString()
    };
    
    console.log('✅ Datos meteorológicos enviados:');
    console.log(`   Temp: ${weatherData.temperatura_actual}°C`);
    console.log(`   Desc: ${weatherData.descripcion}`);
    console.log(`   Alerta: ${weatherData.alerta ? 'SÍ - ' + weatherData.mensaje_alerta : 'NO'}`);
    
    res.json(weatherData);
    
  } catch (error) {
    console.error('❌ Error obteniendo datos meteorológicos:', error.message);
    res.status(500).json({ 
      error: 'Error obteniendo datos meteorológicos',
      details: error.message 
    });
  }
});

// Recibir avisos de presencia del ESP32
app.post('/presence', (req, res) => {
  const { device_id, detected, sensor_type } = req.body;
  
  if (!device_id) {
    console.log('❌ Solicitud rechazada: falta device_id');
    return res.status(400).json({ error: 'device_id es requerido' });
  }
  
  const event = {
    device_id: device_id,
    detected: detected !== undefined ? detected : true,
    sensor_type: sensor_type || 'PIR',
    timestamp: new Date().toISOString(),
    timestamp_unix: Date.now()
  };
  
  // Agregar evento al inicio del array
  presenceEvents.unshift(event);
  
  // Mantener solo los últimos MAX_EVENTS
  if (presenceEvents.length > MAX_EVENTS) {
    presenceEvents = presenceEvents.slice(0, MAX_EVENTS);
  }
  
  console.log('👤 PRESENCIA DETECTADA:');
  console.log(`   Device: ${event.device_id}`);
  console.log(`   Estado: ${event.detected ? 'DETECTADO' : 'NO DETECTADO'}`);
  console.log(`   Sensor: ${event.sensor_type}`);
  console.log(`   Hora: ${event.timestamp}`);
  
  res.json({ 
    success: true,
    message: 'Evento de presencia registrado',
    event: event
  });
});

// Obtener historial de eventos de presencia
app.get('/presence/events', (req, res) => {
  const limit = parseInt(req.query.limit) || 20;
  const device_id = req.query.device_id;
  
  let events = presenceEvents;
  
  // Filtrar por device_id si se proporciona
  if (device_id) {
    events = events.filter(e => e.device_id === device_id);
  }
  
  console.log(`📋 Consultando eventos (limit: ${limit}, device: ${device_id || 'todos'})`);
  
  res.json({
    total: events.length,
    showing: Math.min(limit, events.length),
    events: events.slice(0, limit)
  });
});

// Obtener último evento de presencia
app.get('/presence/last', (req, res) => {
  const device_id = req.query.device_id;
  
  let lastEvent = null;
  
  if (device_id) {
    lastEvent = presenceEvents.find(e => e.device_id === device_id);
  } else {
    lastEvent = presenceEvents[0];
  }
  
  if (lastEvent) {
    console.log(`📌 Último evento consultado: ${lastEvent.device_id}`);
    res.json(lastEvent);
  } else {
    res.status(404).json({ error: 'No hay eventos registrados' });
  }
});

// Limpiar eventos antiguos (opcional)
app.delete('/presence/events', (req, res) => {
  const { device_id } = req.query;
  
  if (device_id) {
    const originalLength = presenceEvents.length;
    presenceEvents = presenceEvents.filter(e => e.device_id !== device_id);
    console.log(`🗑️ Eventos eliminados del device ${device_id}: ${originalLength - presenceEvents.length}`);
    res.json({ 
      success: true,
      deleted: originalLength - presenceEvents.length 
    });
  } else {
    const count = presenceEvents.length;
    presenceEvents = [];
    console.log(`🗑️ Todos los eventos eliminados: ${count}`);
    res.json({ 
      success: true,
      message: 'Todos los eventos eliminados',
      deleted: count
    });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log('\n🚀 ================================');
  console.log(`🚀 SERVIDOR ESP32 INICIADO`);
  console.log(`🚀 Puerto: ${PORT}`);
  console.log('🚀 ================================\n');
  console.log('📡 Endpoints disponibles:');
  console.log(`   GET  / - Info del servidor`);
  console.log(`   GET  /weather/valencia - Datos meteorológicos`);
  console.log(`   POST /presence - Registrar presencia`);
  console.log(`   GET  /presence/events - Historial`);
  console.log(`   GET  /presence/last - Último evento`);
  console.log('\n⏳ Esperando peticiones...\n');
});
