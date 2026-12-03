/* ============================================================================
   ESCENARIOS DE DEMOSTRACIÓN — MAIPO VIGÍA
   Genera estados completos a partir de window.MV_SEMILLA() con marcas de tiempo
   relativas a Date.now() y datos realistas del Cajón del Maipo.
   Los valores son de demostración: no son mediciones reales.
   ========================================================================== */
(function () {
  "use strict";

  const MIN = 60000;

  function formatHHMM(ts) {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return hh + ':' + mm;
  }

  function formatChileDateISO(ts) {
    const d = new Date(ts);
    const tz = (window.MV_CONFIG && window.MV_CONFIG.zonaHoraria) || 'America/Santiago';
    try {
      const parts = new Intl.DateTimeFormat('es-CL', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(d);
      const map = {};
      parts.forEach(function (p) { if (p.type !== 'literal') map[p.type] = p.value; });
      if (map.year && map.month && map.day) {
        return map.year + '-' + map.month + '-' + map.day;
      }
    } catch (_e) { /* fallback local */ }
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function agoLabel(mins) {
    if (mins <= 1) return 'hace 1 min';
    return 'hace ' + mins + ' min';
  }

  function applyStation(station, cfg, now) {
    if (!station || !cfg) return;
    if (cfg.hasSensor === false) {
      station.hasSensor = false;
      station.rainfall_mm = null;
      station.minutesAgo = null;
      station.measuredAt = null;
      station.lastObserverAt = null;
      station.timeText = 'equipo no instalado';
      station.sensorStatus = 'Equipo no instalado todavía';
      station.observerCount24h = 0;
      station.lastObserverHour = 'sin lecturas hoy';
      station.hourly24h = new Array(24).fill(null);
      if (cfg.actions) station.actions = cfg.actions.slice();
      return;
    }

    const mins = cfg.minutesAgo;
    const measuredAt = now - mins * MIN;
    const obsMins = cfg.observerMinutesAgo != null ? cfg.observerMinutesAgo : mins + 4;
    const obsAt = now - obsMins * MIN;

    station.hasSensor = true;
    station.rainfall_mm = cfg.mm;
    station.minutesAgo = mins;
    station.measuredAt = measuredAt;
    station.lastObserverAt = obsAt;
    station.timeText = agoLabel(mins);
    station.sensorStatus = 'Equipo automático operativo';
    station.observerCount24h = cfg.observerCount24h != null ? cfg.observerCount24h : 3;
    station.lastObserverHour = 'hoy a las ' + formatHHMM(obsAt);
    station.hourlyDay = formatChileDateISO(now);
    station.hourly24h = cfg.hourly24h.slice();
    station.actions = cfg.actions.slice();
  }

  function applyRoad(road, cfg, now) {
    if (!road || !cfg) return;
    if (cfg.state === 'sindato') {
      road.state = 'sindato';
      road.updatedAt = null;
      road.source = 'Sin información';
      road.timeLabel = 'sin reporte reciente';
      road.note = cfg.note || 'Sin reporte confirmado todavía.';
      road.pendingReports = cfg.pendingReports || 0;
      road.todayLog = [];
      return;
    }

    const updatedAt = now - cfg.minutesAgo * MIN;
    road.state = cfg.state;
    road.updatedAt = updatedAt;
    road.source = cfg.source;
    road.timeLabel = agoLabel(cfg.minutesAgo);
    road.note = cfg.note;
    road.pendingReports = cfg.pendingReports || 0;
    road.todayLog = (cfg.todayLog || []).map(function (entry) {
      const entryTs = now - entry.minutesAgo * MIN;
      return {
        hora: formatHHMM(entryTs),
        createdAt: entryTs,
        state: entry.state,
        source: entry.source,
        note: entry.note
      };
    });
  }

  function makeReading(opts, now) {
    const ts = now - opts.minutesAgo * MIN;
    const verified = opts.estado_validacion === 'Validada';
    return {
      id: opts.id,
      station_id: opts.station_id,
      point_name: opts.point_name,
      timestamp: new Date(ts).toISOString(),
      timeLabel: agoLabel(opts.minutesAgo),
      rainfall_mm: opts.rainfall_mm,
      estado_lectura: opts.rainfall_mm == null ? 'sin_dato' : 'medida',
      temperature_c: opts.temperature_c != null ? opts.temperature_c : null,
      source: opts.source || 'manual',
      metodo: opts.metodo || (opts.source === 'automatico' ? 'automatico' : 'manual'),
      instrumento: opts.instrumento || 'Tubo comunitario',
      verified: verified,
      estado_validacion: opts.estado_validacion,
      observador_id: opts.observador_id,
      observador_alias: opts.observador_alias,
      verificado_por: verified ? 'Directiva' : null,
      verificado_en: verified ? new Date(ts + 2 * MIN).toISOString() : null,
      corrige_a: null,
      foto: null,
      confianza: verified ? 'alta' : 'media',
      nota: opts.nota || null,
      creadoEn: ts
    };
  }

  function makeRoadChange(opts, now) {
    const ts = now - opts.minutesAgo * MIN;
    return {
      hora: agoLabel(opts.minutesAgo),
      createdAt: ts,
      tramo: opts.tramo,
      state: opts.state,
      informedBy: opts.informedBy,
      confirmedBy: opts.confirmedBy || 'Directiva'
    };
  }

  function makeCitizenReport(opts, now) {
    const ts = now - opts.minutesAgo * MIN;
    return {
      id: opts.id,
      esMio: false,
      road_id: opts.road_id,
      tramo: opts.tramo,
      tipo: opts.tipo,
      suggested_state: opts.suggested_state,
      nota: opts.nota,
      foto: null,
      hora: agoLabel(opts.minutesAgo),
      createdAt: ts,
      estado: 'En revisión',
      source: 'Vecino'
    };
  }

  function syncObservers(state, now) {
    const byId = {};
    state.readings.forEach(function (r) {
      if (r.observador_id && !byId[r.observador_id]) {
        byId[r.observador_id] = r;
      }
    });
    state.observers.forEach(function (o) {
      const r = byId[o.id];
      if (r) {
        o.lastReadingAt = r.creadoEn;
        o.lastReading = r.timeLabel;
      }
    });
    state.updatedAt = now;
    state.roadRefreshedAt = now - 2 * MIN;
    state.updatedLabel = 'hoy a las ' + formatHHMM(now);
    state.roadMinutesSinceRefresh = 2;
  }

  /* --------------------------------------------------------------------------
     ESCENARIO 1: NORMAL
     -------------------------------------------------------------------------- */
  function buildNormal(state, now) {
    const stationCfg = {
      'san-alfonso': {
        mm: 2.4, minutesAgo: 6, observerMinutesAgo: 14, observerCount24h: 3,
        hourly24h: [0,0,0,0,0,0,0,0,0,0,0.2,0.4,0.6,0.5,0.8,1.0,1.2,1.4,1.6,1.8,2.0,2.1,2.3,2.4],
        actions: [
          'Lluvia débil dentro de rangos habituales en San Alfonso.',
          'Estero San Alfonso con caudal normal; mantenga precaución al circular.',
          'Revise el tablero si la lluvia aumenta durante la tarde.'
        ]
      },
      'el-melocoton': {
        mm: 1.8, minutesAgo: 9, observerMinutesAgo: 19, observerCount24h: 2,
        hourly24h: [0,0,0,0,0,0,0,0,0,0,0,0.2,0.4,0.4,0.6,0.8,0.9,1.1,1.3,1.4,1.5,1.6,1.7,1.8],
        actions: [
          'Precipitación leve y sostenida en El Melocotón.',
          'Ruta G-25 expedita; conduzca con luces encendidas.',
          'Sin alertas activas en el sector.'
        ]
      },
      'el-manzano': {
        mm: 1.2, minutesAgo: 12, observerMinutesAgo: 24, observerCount24h: 2,
        hourly24h: [0,0,0,0,0,0,0,0,0,0,0,0,0.1,0.2,0.3,0.4,0.6,0.7,0.8,0.9,1.0,1.0,1.1,1.2],
        actions: [
          'Lluvia débil en El Manzano sin acumulación relevante.',
          'Tránsito normal por la ruta principal.',
          'Consulte los sectores altos antes de subir hacia precordillera.'
        ]
      },
      'el-canelo': {
        mm: 0.8, minutesAgo: 15, observerMinutesAgo: 29, observerCount24h: 2,
        hourly24h: [0,0,0,0,0,0,0,0,0,0,0,0,0,0.1,0.2,0.2,0.3,0.4,0.5,0.6,0.6,0.7,0.7,0.8],
        actions: [
          'Llovizna suave en El Canelo.',
          'Calzada húmeda pero tránsito completamente expedito.',
          'Sin novedades reportadas por observadores.'
        ]
      },
      'san-gabriel': {
        mm: 3.1, minutesAgo: 5, observerMinutesAgo: 12, observerCount24h: 4,
        hourly24h: [0,0,0,0,0,0,0,0,0.2,0.3,0.5,0.7,0.9,1.1,1.3,1.5,1.8,2.0,2.3,2.5,2.7,2.8,3.0,3.1],
        actions: [
          'Lluvia débil a moderada en precordillera (San Gabriel).',
          'Condición estable; verifique el estado de la ruta antes de continuar al interior.',
          'El tablero no reemplaza las alertas oficiales.'
        ]
      },
      'plaza-de-armas': {
        mm: 0.5, minutesAgo: 18, observerMinutesAgo: 32, observerCount24h: 1,
        hourly24h: [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0.1,0.1,0.2,0.2,0.3,0.3,0.4,0.4,0.5,0.5],
        actions: [
          'Llovizna débil en el centro de San José de Maipo.',
          'Actividad y desplazamiento habituales en el pueblo.',
          'Revise sectores altos si planea subir por la G-25.'
        ]
      }
    };

    state.stations.forEach(function (st) {
      applyStation(st, stationCfg[st.id], now);
    });

    const roadSources = {
      'plaza-de-armas': 'Directiva',
      'el-canelo': 'Observadora El Canelo',
      'el-manzano': 'Observadora El Manzano',
      'el-melocoton': 'Observador El Melocotón',
      'san-alfonso': 'Observador San Alfonso',
      'san-gabriel': 'Observador San Gabriel'
    };

    state.roads.forEach(function (road, idx) {
      const mins = 8 + idx * 4;
      const src = roadSources[road.id] || 'Directiva';
      applyRoad(road, {
        state: 'verde',
        minutesAgo: mins,
        source: src,
        note: 'Tránsito expedito con lluvia débil.',
        pendingReports: 0,
        todayLog: [
          { minutesAgo: mins, state: 'verde', source: src, note: 'Tránsito expedito con lluvia débil.' },
          { minutesAgo: mins + 95, state: 'verde', source: 'Directiva', note: 'Apertura de jornada sin novedades.' }
        ]
      }, now);
    });

    state.readings = [
      makeReading({ id: 'MV-1011', station_id: 'san-gabriel', point_name: 'San Gabriel', minutesAgo: 12, rainfall_mm: 3.1, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-06', observador_alias: 'Observador San Gabriel', nota: 'Lluvia pareja y fría, sin turbiedad.' }, now),
      makeReading({ id: 'MV-1012', station_id: 'san-alfonso', point_name: 'San Alfonso', minutesAgo: 14, rainfall_mm: 2.4, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-01', observador_alias: 'Observador San Alfonso', nota: 'Estero en nivel normal.' }, now),
      makeReading({ id: 'MV-1013', station_id: 'el-melocoton', point_name: 'El Melocotón', minutesAgo: 19, rainfall_mm: 1.8, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-04', observador_alias: 'Observador El Melocotón' }, now),
      makeReading({ id: 'MV-1014', station_id: 'el-manzano', point_name: 'El Manzano', minutesAgo: 24, rainfall_mm: 1.2, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-02', observador_alias: 'Observadora El Manzano' }, now),
      makeReading({ id: 'MV-1015', station_id: 'el-canelo', point_name: 'El Canelo', minutesAgo: 29, rainfall_mm: 0.8, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-05', observador_alias: 'Observadora El Canelo' }, now),
      makeReading({ id: 'MV-1016', station_id: 'plaza-de-armas', point_name: 'Plaza de Armas', minutesAgo: 32, rainfall_mm: 0.5, source: 'oficial', metodo: 'oficial', instrumento: 'Pluviómetro comunitario', estado_validacion: 'Validada', observador_id: 'OBS-03', observador_alias: 'Directiva' }, now)
    ];

    state.roadChanges = [
      makeRoadChange({ minutesAgo: 28, tramo: 'San Gabriel', state: 'verde', informedBy: 'Observador San Gabriel', confirmedBy: 'Directiva' }, now),
      makeRoadChange({ minutesAgo: 44, tramo: 'San Alfonso', state: 'verde', informedBy: 'Observador San Alfonso', confirmedBy: 'Directiva' }, now)
    ];

    state.citizenReports = [];
    syncObservers(state, now);
    return state;
  }

  /* --------------------------------------------------------------------------
     ESCENARIO 2: ÁMBAR · OJO
     -------------------------------------------------------------------------- */
  function buildAmbar(state, now) {
    const stationCfg = {
      'san-alfonso': {
        mm: 9.6, minutesAgo: 4, observerMinutesAgo: 11, observerCount24h: 5,
        hourly24h: [0.2,0.4,0.4,0.6,0.8,1.0,1.2,1.5,1.8,2.1,2.4,2.8,3.2,3.8,4.4,5.0,5.6,6.3,7.0,7.6,8.2,8.8,9.2,9.6],
        actions: [
          'Lluvia en aumento en San Alfonso: mantenga atención sobre el Estero San Alfonso.',
          'Evite cruzar badenes con escurrimiento y revise el estado de la G-25.',
          'Prepare linterna y teléfonos de emergencia por si la precipitación sigue subiendo.'
        ]
      },
      'san-gabriel': {
        mm: 8.2, minutesAgo: 7, observerMinutesAgo: 16, observerCount24h: 4,
        hourly24h: [0.2,0.3,0.4,0.5,0.7,0.9,1.1,1.3,1.6,1.9,2.2,2.6,3.0,3.4,3.9,4.5,5.0,5.6,6.1,6.6,7.1,7.5,7.9,8.2],
        actions: [
          'Precipitación moderada sostenida en precordillera (San Gabriel).',
          'No hay reporte reciente del camino en este tramo: consulte antes de subir.',
          'Atento a posibles rodados menores en sectores de cuesta.'
        ]
      },
      'el-melocoton': {
        mm: 6.8, minutesAgo: 6, observerMinutesAgo: 15, observerCount24h: 4,
        hourly24h: [0,0.2,0.2,0.4,0.5,0.6,0.8,1.0,1.2,1.5,1.8,2.1,2.5,2.9,3.3,3.7,4.2,4.6,5.1,5.5,5.9,6.2,6.5,6.8],
        actions: [
          'Lluvia moderada en El Melocotón con agua acumulada en curva sur.',
          'Reduzca velocidad y respete señalización en la G-25.',
          'Evite estacionar cerca de cunetas o bajadas de agua.'
        ]
      },
      'el-manzano': {
        mm: 3.4, minutesAgo: 10, observerMinutesAgo: 21, observerCount24h: 3,
        hourly24h: [0,0,0,0.1,0.2,0.3,0.4,0.5,0.6,0.8,1.0,1.2,1.4,1.6,1.8,2.0,2.2,2.4,2.6,2.8,3.0,3.1,3.3,3.4],
        actions: [
          'Lluvia débil a moderada en El Manzano, todavía bajo umbral de precaución.',
          'Camino expedito en el tramo local; revise El Melocotón si sube hacia el interior.',
          'Mantenga seguimiento en la próxima hora.'
        ]
      },
      'el-canelo': {
        mm: 2.1, minutesAgo: 13, observerMinutesAgo: 26, observerCount24h: 2,
        hourly24h: [0,0,0,0,0.1,0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8,0.9,1.0,1.2,1.3,1.4,1.6,1.7,1.8,1.9,2.0,2.1],
        actions: [
          'Lluvia débil en El Canelo sin afectación en el camino.',
          'Si viaja hacia San Alfonso o San Gabriel, considere precaución desde El Melocotón.',
          'Conduzca con distancia de frenado sobre pavimento húmedo.'
        ]
      },
      'plaza-de-armas': {
        hasSensor: false,
        actions: [
          'El punto todavía no tiene equipo instalado.',
          'Revise el punto más cercano en El Canelo.',
          'Si es observador acreditado, puede registrar lectura manual.'
        ]
      }
    };

    state.stations.forEach(function (st) {
      applyStation(st, stationCfg[st.id], now);
    });

    const roadCfg = {
      'plaza-de-armas': {
        state: 'verde', minutesAgo: 18, source: 'Directiva',
        note: 'Tránsito expedito con calzada húmeda.', pendingReports: 0,
        todayLog: [{ minutesAgo: 18, state: 'verde', source: 'Directiva', note: 'Tránsito expedito con calzada húmeda.' }]
      },
      'el-canelo': {
        state: 'verde', minutesAgo: 15, source: 'Observadora El Canelo',
        note: 'Tránsito normal, sin acumulación de agua.', pendingReports: 0,
        todayLog: [{ minutesAgo: 15, state: 'verde', source: 'Observadora El Canelo', note: 'Tránsito normal, sin acumulación de agua.' }]
      },
      'el-manzano': {
        state: 'verde', minutesAgo: 12, source: 'Observadora El Manzano',
        note: 'Paso expedito; visibilidad reducida por lluvia.', pendingReports: 0,
        todayLog: [{ minutesAgo: 12, state: 'verde', source: 'Observadora El Manzano', note: 'Paso expedito; visibilidad reducida por lluvia.' }]
      },
      'el-melocoton': {
        state: 'ambar', minutesAgo: 7, source: 'Vecino (confirmado por Directiva)',
        note: 'Agua en la calzada en curva sur', pendingReports: 2,
        todayLog: [
          { minutesAgo: 7, state: 'ambar', source: 'Directiva', note: 'Agua en la calzada en curva sur' },
          { minutesAgo: 62, state: 'verde', source: 'Observador El Melocotón', note: 'Tránsito normal con lluvia leve.' }
        ]
      },
      'san-alfonso': {
        state: 'ambar', minutesAgo: 9, source: 'Observador San Alfonso',
        note: 'Arrastre menor en badén', pendingReports: 0,
        todayLog: [
          { minutesAgo: 9, state: 'ambar', source: 'Observador San Alfonso', note: 'Arrastre menor en badén' },
          { minutesAgo: 75, state: 'verde', source: 'Observador San Alfonso', note: 'Sin novedad a primera hora.' }
        ]
      },
      'san-gabriel': {
        state: 'sindato',
        note: 'Sin reporte confirmado en la última hora.',
        pendingReports: 0
      }
    };

    state.roads.forEach(function (road) {
      applyRoad(road, roadCfg[road.id], now);
    });

    state.readings = [
      makeReading({ id: 'MV-2041', station_id: 'san-alfonso', point_name: 'San Alfonso', minutesAgo: 5, rainfall_mm: 10.2, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'En revisión', observador_id: 'OBS-01', observador_alias: 'Observador San Alfonso', nota: 'Chubasco fuerte recién pasado, pendiente validación.' }, now),
      makeReading({ id: 'MV-2040', station_id: 'san-alfonso', point_name: 'San Alfonso', minutesAgo: 11, rainfall_mm: 9.6, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-01', observador_alias: 'Observador San Alfonso', nota: 'Aumentó intensidad en los últimos 20 minutos.' }, now),
      makeReading({ id: 'MV-2039', station_id: 'el-melocoton', point_name: 'El Melocotón', minutesAgo: 15, rainfall_mm: 6.8, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-04', observador_alias: 'Observador El Melocotón', nota: 'Cunetas con escurrimiento rápido.' }, now),
      makeReading({ id: 'MV-2038', station_id: 'san-gabriel', point_name: 'San Gabriel', minutesAgo: 16, rainfall_mm: 8.2, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-06', observador_alias: 'Observador San Gabriel' }, now),
      makeReading({ id: 'MV-2037', station_id: 'el-manzano', point_name: 'El Manzano', minutesAgo: 21, rainfall_mm: 3.4, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-02', observador_alias: 'Observadora El Manzano' }, now),
      makeReading({ id: 'MV-2036', station_id: 'el-canelo', point_name: 'El Canelo', minutesAgo: 26, rainfall_mm: 2.1, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-05', observador_alias: 'Observadora El Canelo' }, now)
    ];

    state.roadChanges = [
      makeRoadChange({ minutesAgo: 7, tramo: 'El Melocotón', state: 'ambar', informedBy: 'Vecino', confirmedBy: 'Directiva' }, now),
      makeRoadChange({ minutesAgo: 9, tramo: 'San Alfonso', state: 'ambar', informedBy: 'Observador San Alfonso', confirmedBy: 'Directiva' }, now)
    ];

    state.citizenReports = [
      makeCitizenReport({ id: 'AV-301', road_id: 'el-melocoton', tramo: 'El Melocotón', tipo: 'Agua en la calzada', suggested_state: 'ambar', nota: 'Poza profunda en la curva sur, autos pasan despacio por una pista.', minutesAgo: 4 }, now),
      makeCitizenReport({ id: 'AV-302', road_id: 'el-melocoton', tramo: 'El Melocotón', tipo: 'Barro o piedras', suggested_state: 'ambar', nota: 'Escurrimiento de barro desde la ladera junto al paradero.', minutesAgo: 11 }, now)
    ];

    syncObservers(state, now);
    return state;
  }

  /* --------------------------------------------------------------------------
     ESCENARIO 3: ROJO · PELIGRO
     -------------------------------------------------------------------------- */
  function buildRojo(state, now) {
    const stationCfg = {
      'san-alfonso': {
        mm: 19.2, minutesAgo: 3, observerMinutesAgo: 8, observerCount24h: 8,
        hourly24h: [0.4,0.6,0.9,1.2,1.6,2.2,2.8,3.6,4.5,5.6,6.8,8.0,9.4,10.8,12.2,13.6,15.0,16.1,17.0,17.8,18.4,18.8,19.0,19.2],
        actions: [
          'No baje al estero ni a la quebrada: lluvia intensa sobre umbral de peligro.',
          'Aléjese de cauces, badenes y laderas con escurrimiento de barro.',
          'Siga indicaciones oficiales de SENAPRED y Carabineros; acceso restringido desde El Melocotón.'
        ]
      },
      'san-gabriel': {
        mm: 16.8, minutesAgo: 4, observerMinutesAgo: 10, observerCount24h: 7,
        hourly24h: [0.3,0.5,0.8,1.1,1.5,2.0,2.6,3.3,4.2,5.1,6.2,7.4,8.6,9.8,11.0,12.2,13.4,14.3,15.0,15.6,16.0,16.3,16.6,16.8],
        actions: [
          'No baje al estero ni a la quebrada; tormenta intensa en alta cordillera.',
          'No intente transitar por la cuesta de San Gabriel por rodados activos.',
          'Siga indicaciones oficiales de SENAPRED y Carabineros y manténgase en lugar seguro.'
        ]
      },
      'el-melocoton': {
        mm: 11.4, minutesAgo: 5, observerMinutesAgo: 12, observerCount24h: 6,
        hourly24h: [0.2,0.3,0.5,0.7,1.0,1.4,1.9,2.4,3.1,3.8,4.6,5.4,6.2,7.0,7.8,8.5,9.2,9.8,10.2,10.6,10.9,11.1,11.3,11.4],
        actions: [
          'Corte preventivo de Carabineros en El Melocotón por bajada de agua.',
          'No intente avanzar hacia San Alfonso ni cruzar sectores anegados.',
          'Siga las instrucciones de Carabineros y mantenga despejada la ruta de emergencia.'
        ]
      },
      'el-manzano': {
        mm: 6.2, minutesAgo: 7, observerMinutesAgo: 15, observerCount24h: 5,
        hourly24h: [0,0.1,0.2,0.3,0.5,0.7,1.0,1.3,1.7,2.1,2.5,3.0,3.4,3.8,4.2,4.6,4.9,5.2,5.5,5.7,5.9,6.0,6.1,6.2],
        actions: [
          'Precaución en El Manzano: agua y barro en berma de la G-25.',
          'Evite subir hacia El Melocotón o San Alfonso mientras dure el corte.',
          'Conduzca a baja velocidad y atento a desvíos.'
        ]
      },
      'el-canelo': {
        mm: 3.8, minutesAgo: 9, observerMinutesAgo: 18, observerCount24h: 4,
        hourly24h: [0,0,0.1,0.2,0.3,0.4,0.6,0.8,1.0,1.2,1.5,1.8,2.0,2.3,2.5,2.7,2.9,3.1,3.3,3.4,3.6,3.7,3.7,3.8],
        actions: [
          'Lluvia moderada en El Canelo; camino local transitable con precaución.',
          'Recuerde que hay corte preventivo más arriba en El Melocotón.',
          'No viaje hacia la precordillera si no es estrictamente necesario.'
        ]
      },
      'plaza-de-armas': {
        mm: 2.0, minutesAgo: 11, observerMinutesAgo: 20, observerCount24h: 3,
        hourly24h: [0,0,0,0.1,0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.9,1.0,1.1,1.3,1.4,1.5,1.6,1.7,1.8,1.9,1.9,2.0,2.0],
        actions: [
          'Lluvia débil en el centro de San José de Maipo, pero tormenta intensa en sectores altos.',
          'Evite subir por la G-25 hacia El Melocotón, San Alfonso y San Gabriel.',
          'Manténgase informado por canales oficiales de SENAPRED y Municipio.'
        ]
      }
    };

    state.stations.forEach(function (st) {
      applyStation(st, stationCfg[st.id], now);
    });

    const roadCfg = {
      'plaza-de-armas': {
        state: 'verde', minutesAgo: 10, source: 'Directiva',
        note: 'Tránsito urbano operativo; se recomienda no subir al interior.', pendingReports: 0,
        todayLog: [{ minutesAgo: 10, state: 'verde', source: 'Directiva', note: 'Tránsito urbano operativo; se recomienda no subir al interior.' }]
      },
      'el-canelo': {
        state: 'verde', minutesAgo: 12, source: 'Observadora El Canelo',
        note: 'Calzada húmeda, tránsito expedito hacia el pueblo.', pendingReports: 0,
        todayLog: [{ minutesAgo: 12, state: 'verde', source: 'Observadora El Canelo', note: 'Calzada húmeda, tránsito expedito hacia el pueblo.' }]
      },
      'el-manzano': {
        state: 'ambar', minutesAgo: 6, source: 'Observadora El Manzano',
        note: 'Agua y barro en berma', pendingReports: 0,
        todayLog: [
          { minutesAgo: 6, state: 'ambar', source: 'Observadora El Manzano', note: 'Agua y barro en berma' },
          { minutesAgo: 55, state: 'verde', source: 'Observadora El Manzano', note: 'Tránsito con lluvia moderada.' }
        ]
      },
      'el-melocoton': {
        state: 'rojo', minutesAgo: 4, source: 'Carabineros (confirmado por Directiva)',
        note: 'Corte preventivo de Carabineros por bajada de agua', pendingReports: 3,
        todayLog: [
          { minutesAgo: 4, state: 'rojo', source: 'Directiva', note: 'Corte preventivo de Carabineros por bajada de agua' },
          { minutesAgo: 38, state: 'ambar', source: 'Observador El Melocotón', note: 'Agua cruzando la calzada en curva sur.' }
        ]
      },
      'san-alfonso': {
        state: 'sindato',
        note: 'Sin reporte confirmado tras el corte en El Melocotón.',
        pendingReports: 0
      },
      'san-gabriel': {
        state: 'rojo', minutesAgo: 5, source: 'Observador San Gabriel',
        note: 'Rodados menores en cuesta', pendingReports: 0,
        todayLog: [
          { minutesAgo: 5, state: 'rojo', source: 'Observador San Gabriel', note: 'Rodados menores en cuesta' },
          { minutesAgo: 46, state: 'ambar', source: 'Observador San Gabriel', note: 'Caída de piedras pequeñas en berma.' }
        ]
      }
    };

    state.roads.forEach(function (road) {
      applyRoad(road, roadCfg[road.id], now);
    });

    state.readings = [
      makeReading({ id: 'MV-3092', station_id: 'san-alfonso', point_name: 'San Alfonso', minutesAgo: 3, rainfall_mm: 20.4, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'En revisión', observador_id: 'OBS-01', observador_alias: 'Observador San Alfonso', nota: 'Lluvia muy fuerte y ruido en la quebrada; pendiente revisión.' }, now),
      makeReading({ id: 'MV-3091', station_id: 'san-alfonso', point_name: 'San Alfonso', minutesAgo: 8, rainfall_mm: 19.2, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-01', observador_alias: 'Observador San Alfonso', nota: 'Estero turbio y crecido.' }, now),
      makeReading({ id: 'MV-3090', station_id: 'san-gabriel', point_name: 'San Gabriel', minutesAgo: 10, rainfall_mm: 16.8, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-06', observador_alias: 'Observador San Gabriel', nota: 'Precipitación intensa en cuesta.' }, now),
      makeReading({ id: 'MV-3089', station_id: 'el-melocoton', point_name: 'El Melocotón', minutesAgo: 12, rainfall_mm: 11.4, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-04', observador_alias: 'Observador El Melocotón', nota: 'Bajada de agua sobre la G-25.' }, now),
      makeReading({ id: 'MV-3088', station_id: 'el-manzano', point_name: 'El Manzano', minutesAgo: 15, rainfall_mm: 6.2, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-02', observador_alias: 'Observadora El Manzano' }, now),
      makeReading({ id: 'MV-3087', station_id: 'el-canelo', point_name: 'El Canelo', minutesAgo: 18, rainfall_mm: 3.8, source: 'manual', instrumento: 'Tubo comunitario', estado_validacion: 'Validada', observador_id: 'OBS-05', observador_alias: 'Observadora El Canelo' }, now)
    ];

    state.roadChanges = [
      makeRoadChange({ minutesAgo: 4, tramo: 'El Melocotón', state: 'rojo', informedBy: 'Carabineros', confirmedBy: 'Directiva' }, now),
      makeRoadChange({ minutesAgo: 5, tramo: 'San Gabriel', state: 'rojo', informedBy: 'Observador San Gabriel', confirmedBy: 'Directiva' }, now),
      makeRoadChange({ minutesAgo: 6, tramo: 'El Manzano', state: 'ambar', informedBy: 'Observadora El Manzano', confirmedBy: 'Directiva' }, now)
    ];

    state.citizenReports = [
      makeCitizenReport({ id: 'AV-401', road_id: 'el-melocoton', tramo: 'El Melocotón', tipo: 'Camino cortado', suggested_state: 'rojo', nota: 'Carabineros detuvo el tránsito hacia arriba por bajada de agua con sedimentos.', minutesAgo: 3 }, now),
      makeCitizenReport({ id: 'AV-402', road_id: 'el-melocoton', tramo: 'El Melocotón', tipo: 'Agua en la calzada', suggested_state: 'rojo', nota: 'El agua cruza ambas pistas a la altura del puente.', minutesAgo: 6 }, now),
      makeCitizenReport({ id: 'AV-403', road_id: 'el-melocoton', tramo: 'El Melocotón', tipo: 'Barro o piedras', suggested_state: 'ambar', nota: 'Piedras sueltas en la salida norte del sector.', minutesAgo: 12 }, now)
    ];

    syncObservers(state, now);
    return state;
  }

  window.MV_ESCENARIOS = {
    lista: [
      { id: 'normal', label: 'Normal', shortLabel: 'Normal', descripcion: 'Lluvia débil y tránsito expedito en los 6 sectores' },
      { id: 'ambar', label: 'Ámbar · Ojo', shortLabel: 'Ámbar', descripcion: 'Lluvia en aumento en precordillera y precaución en G-25' },
      { id: 'rojo', label: 'Rojo · Peligro', shortLabel: 'Rojo', descripcion: 'Tormenta intensa en San Alfonso y San Gabriel + acceso restringido' }
    ],
    crear: function (id) {
      if (typeof window.MV_SEMILLA !== 'function') return null;
      const base = window.MV_SEMILLA();
      const now = Date.now();
      if (id === 'normal') return buildNormal(base, now);
      if (id === 'ambar') return buildAmbar(base, now);
      if (id === 'rojo') return buildRojo(base, now);
      return null;
    }
  };
})();
