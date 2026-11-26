/*
 * Weather app: forecast from Open-Meteo (free, no key, CC BY 4.0 - attribution shown in the app).
 * Places: own location (geolocation, needs HTTPS or localhost) or searched cities (Open-Meteo geocoding).
 * Only the coordinates / the typed city name are sent to Open-Meteo. Last result is cached for offline use.
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var API = 'https://api.open-meteo.com/v1/forecast';
  var GEO = 'https://geocoding-api.open-meteo.com/v1/search';
  var FRESH_MS = 10 * 60 * 1000;
  var MAX_PLACES = 10;

  /* ---------- weather codes (WMO) ---------- */

  function kind(code) {
    if (code === 0 || code === 1) return 'clear';
    if (code === 2) return 'partly';
    if (code === 3) return 'cloudy';
    if (code === 45 || code === 48) return 'fog';
    if (code >= 51 && code <= 57) return 'drizzle';
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'storm';
    return 'cloudy';
  }

  var TEXT = {
    0: 'Clear sky', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Icy fog',
    51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
    61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
    71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Rain showers', 81: 'Rain showers',
    82: 'Heavy showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm, hail',
    99: 'Thunderstorm, hail'
  };

  var CLOUD = 'M7.5 18.5h9.8a3.7 3.7 0 0 0 .3-7.4 5.2 5.2 0 0 0-10 1.5 3 3 0 0 0-.1 5.9z';
  var ICONS = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    moon: '<path d="M15.5 3.8a8.2 8.2 0 1 0 4.7 11.4A6.8 6.8 0 0 1 15.5 3.8z"/>',
    partlyDay: '<circle cx="8.5" cy="8.5" r="3"/><path d="M8.5 2.8v1.2M2.8 8.5H4M4.5 4.5l.9.9M12.5 4.5l-.9.9"/><path d="' + CLOUD + '"/>',
    partlyNight: '<path d="M10.5 3.5a5 5 0 1 0 2.9 7"/><path d="' + CLOUD + '"/>',
    cloudy: '<path d="' + CLOUD + '"/>',
    fog: '<path d="M4 9h16M6 13h12M4 17h16"/>',
    drizzle: '<path d="M7.5 15h9.8a3.7 3.7 0 0 0 .3-7.4 5.2 5.2 0 0 0-10 1.5 3 3 0 0 0-.1 5.9z"/><path d="M9 18l-.5 1.5M13 18l-.5 1.5M17 18l-.5 1.5"/>',
    rain: '<path d="M7.5 14h9.8a3.7 3.7 0 0 0 .3-7.4 5.2 5.2 0 0 0-10 1.5 3 3 0 0 0-.1 5.9z"/><path d="M9 17l-1.2 3M13 17l-1.2 3M17 17l-1.2 3"/>',
    snow: '<path d="M7.5 14h9.8a3.7 3.7 0 0 0 .3-7.4 5.2 5.2 0 0 0-10 1.5 3 3 0 0 0-.1 5.9z"/><path d="M9 18v2M8 19h2M14 18v2M13 19h2"/>',
    storm: '<path d="M7.5 14h9.8a3.7 3.7 0 0 0 .3-7.4 5.2 5.2 0 0 0-10 1.5 3 3 0 0 0-.1 5.9z"/><path d="M12.5 14l-2 3.5h3l-2 3.5"/>'
  };

  function icon(code, day) {
    var k = kind(code);
    var name = k === 'clear' ? (day ? 'sun' : 'moon') : k === 'partly' ? (day ? 'partlyDay' : 'partlyNight') : k;
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" ' +
      'stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>';
  }

  /* ---------- service ---------- */

  function places() {
    var p = JOS.store.get('weather.places', []);
    return Array.isArray(p) ? p : [];
  }

  function savePlaces(list) {
    JOS.store.set('weather.places', list.slice(0, MAX_PLACES));
  }

  function unit() {
    return JOS.store.get('weather.unit', 'C') === 'F' ? 'F' : 'C';
  }

  function cacheGet(id) {
    var c = JOS.store.get('weather.cache', {}) || {};
    return c[id] || null;
  }

  function cacheSet(id, entry) {
    var c = JOS.store.get('weather.cache', {}) || {};
    var ids = places().map(function (p) { return p.id; });
    Object.keys(c).forEach(function (k) { if (ids.indexOf(k) < 0) delete c[k]; });
    c[id] = entry;
    JOS.store.set('weather.cache', c);
  }

  function getJson(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('The weather service answered ' + r.status + '.');
      return r.json();
    });
  }

  var service = {
    places: places,
    unit: unit,
    kind: kind,
    text: function (code) { return TEXT[code] || 'Weather'; },
    icon: icon,

    current: function () {
      var list = places();
      if (!list.length) return null;
      var i = JOS.clamp(JOS.store.get('weather.index', 0), 0, list.length - 1);
      return list[i];
    },

    load: function (place, force) {
      var cached = cacheGet(place.id);
      if (!force && cached && cached.unit === unit() && Date.now() - cached.time < FRESH_MS) {
        return Promise.resolve(cached);
      }
      var f = unit() === 'F';
      var url = API + '?latitude=' + place.lat.toFixed(3) + '&longitude=' + place.lon.toFixed(3) +
        '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day' +
        '&hourly=temperature_2m,weather_code,precipitation_probability,is_day' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,uv_index_max' +
        '&timezone=auto&forecast_days=7' +
        (f ? '&temperature_unit=fahrenheit&wind_speed_unit=mph' : '');
      return getJson(url).then(function (data) {
        var entry = { time: Date.now(), unit: unit(), data: trim(data) };
        cacheSet(place.id, entry);
        JOS.emit('weather');
        return entry;
      });
    },

    cached: cacheGet,

    geocode: function (q) {
      return getJson(GEO + '?name=' + encodeURIComponent(q) + '&count=8&language=en&format=json').then(function (d) {
        return (d.results || []).map(function (r) {
          return {
            id: 'g' + r.id,
            name: r.name,
            region: [r.admin1, r.country].filter(Boolean).join(', '),
            lat: r.latitude,
            lon: r.longitude
          };
        });
      });
    },

    locate: function () {
      return new Promise(function (resolve, reject) {
        if (!navigator.geolocation) {
          reject(new Error('Location is not available on this device.'));
          return;
        }
        navigator.geolocation.getCurrentPosition(function (pos) {
          resolve({ id: 'here', name: 'My location', region: 'Current position', gps: true,
            lat: pos.coords.latitude, lon: pos.coords.longitude });
        }, function (err) {
          reject(new Error(err && err.code === 1 ? 'Location access was not allowed.' : 'Could not find your location.'));
        }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60 * 1000 });
      });
    },

    addPlace: function (p) {
      var list = places().filter(function (x) { return x.id !== p.id; });
      if (p.gps) list.unshift(p);
      else list.push(p);
      savePlaces(list);
      JOS.store.set('weather.index', list.indexOf(p) >= 0 ? list.indexOf(p) : list.length - 1);
    },

    removePlace: function (id) {
      savePlaces(places().filter(function (x) { return x.id !== id; }));
      JOS.store.set('weather.index', 0);
    },

    /** "18° Berlin" for the home widget (from the cache, never fetches). */
    summary: function () {
      var p = service.current();
      if (!p) return '';
      var c = cacheGet(p.id);
      if (!c || Date.now() - c.time > 6 * 3600 * 1000) return '';
      return Math.round(c.data.current.temperature_2m) + '° ' + p.name;
    }
  };

  /** Keeps only what the app shows (smaller cache in localStorage). */
  function trim(d) {
    return {
      current: d.current,
      hourly: d.hourly,
      daily: d.daily,
      units: { wind: d.current_units ? d.current_units.wind_speed_10m : 'km/h' }
    };
  }

  JOS.weatherService = service;

  /* ---------- UI helpers ---------- */

  function hourLabel(iso) {
    var h = parseInt(iso.slice(11, 13), 10);
    var m = parseInt(iso.slice(14, 16), 10) || 0;
    var d = new Date();
    d.setHours(h, m, 0, 0);
    return JOS.formatTime(d, { suffix: true });
  }

  function hourShort(iso) {
    var h = parseInt(iso.slice(11, 13), 10);
    if (JOS.settings.get('clock24')) return JOS.pad2(h);
    return (h % 12 || 12) + (h < 12 ? 'am' : 'pm');
  }

  function dayName(iso, i) {
    if (i === 0) return 'Today';
    var p = iso.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    try {
      return d.toLocaleDateString('en-US', { weekday: 'short' });
    } catch (e) {
      return d.toDateString().slice(0, 3);
    }
  }

  function deg(v) {
    return Math.round(v) + '°';
  }

  var LIST_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
    '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="0.8"/><circle cx="4" cy="12" r="0.8"/><circle cx="4" cy="18" r="0.8"/></svg>';
  var REFRESH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
    'stroke-linejoin="round"><path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M19 4v4h-4"/></svg>';
  var PIN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
    'stroke-linejoin="round"><path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/></svg>';

  /* ---------- app ---------- */

  function render(body) {
    var root = JOS.el('div', 'wx');
    body.appendChild(root);
    var bar = JOS.el('div', 'wx-bar');
    var placesBtn = JOS.el('button', 'wx-btn');
    placesBtn.type = 'button';
    placesBtn.innerHTML = LIST_SVG;
    placesBtn.setAttribute('aria-label', 'Places');
    var dots = JOS.el('div', 'wx-dots');
    var refreshBtn = JOS.el('button', 'wx-btn');
    refreshBtn.type = 'button';
    refreshBtn.innerHTML = REFRESH_SVG;
    refreshBtn.setAttribute('aria-label', 'Refresh');
    bar.appendChild(placesBtn);
    bar.appendChild(dots);
    bar.appendChild(refreshBtn);
    root.appendChild(bar);
    var main = JOS.el('div', 'wx-main scroll');
    root.appendChild(main);
    var sheet = JOS.el('div', 'wx-places');
    root.appendChild(sheet);

    var loading = 0;

    function paintBackground(entry) {
      var k = 'cloudy';
      var day = true;
      if (entry) {
        k = kind(entry.data.current.weather_code);
        day = !!entry.data.current.is_day;
      }
      root.className = 'wx wx-' + k + (day ? ' day' : ' night');
    }

    function renderDots() {
      var list = places();
      var cur = JOS.store.get('weather.index', 0);
      dots.innerHTML = '';
      if (list.length < 2) return;
      list.forEach(function (p, i) {
        var d = JOS.el('i', i === cur ? 'on' : '');
        if (p.gps) d.className += ' gps';
        dots.appendChild(d);
      });
    }

    function empty() {
      paintBackground(null);
      main.innerHTML = '';
      var box = JOS.el('div', 'wx-empty');
      box.innerHTML = '<div class="wx-big-icon">' + icon(2, true) + '</div>';
      box.appendChild(JOS.el('h2', null, 'Where are you?'));
      box.appendChild(JOS.el('p', null, 'Use your location or search for a city. Only the coordinates go to Open-Meteo.'));
      box.appendChild(JOS.ui.button('Use my location', 'primary', useLocation));
      box.appendChild(JOS.ui.button('Search a city', 'plain', openPlaces));
      main.appendChild(box);
    }

    function show(force) {
      renderDots();
      var p = service.current();
      if (!p) return empty();
      var cached = service.cached(p.id);
      if (cached && cached.unit === unit()) draw(p, cached, false);
      else {
        main.innerHTML = '';
        main.appendChild(JOS.el('div', 'wx-loading', 'Loading weather for ' + p.name + '...'));
      }
      var token = ++loading;
      refreshBtn.classList.add('spin');
      service.load(p, force).then(function (entry) {
        if (token !== loading) return;
        refreshBtn.classList.remove('spin');
        draw(p, entry, false);
      }).catch(function (e) {
        if (token !== loading) return;
        refreshBtn.classList.remove('spin');
        if (cached && cached.unit === unit()) {
          draw(p, cached, true);
          return;
        }
        main.innerHTML = '';
        var box = JOS.el('div', 'wx-empty');
        box.appendChild(JOS.el('h2', null, 'No weather right now'));
        box.appendChild(JOS.el('p', null, (e && e.message ? e.message + ' ' : '') + 'Check the internet connection.'));
        box.appendChild(JOS.ui.button('Try again', 'primary', function () { show(true); }));
        main.appendChild(box);
      });
    }

    function draw(p, entry, offline) {
      var d = entry.data;
      var c = d.current;
      paintBackground(entry);
      var keepScroll = main.scrollTop;
      main.innerHTML = '';

      var hero = JOS.el('div', 'wx-hero');
      var name = JOS.el('div', 'wx-place');
      name.innerHTML = (p.gps ? PIN_SVG : '') + JOS.escapeHtml(p.name);
      hero.appendChild(name);
      hero.appendChild(JOS.el('div', 'wx-temp', deg(c.temperature_2m)));
      hero.appendChild(JOS.el('div', 'wx-cond', service.text(c.weather_code)));
      hero.appendChild(JOS.el('div', 'wx-hl', 'H ' + deg(d.daily.temperature_2m_max[0]) + '   L ' + deg(d.daily.temperature_2m_min[0])));
      main.appendChild(hero);

      if (offline) {
        main.appendChild(JOS.el('div', 'wx-note', 'Offline - showing the forecast from ' + JOS.formatTime(new Date(entry.time), { suffix: true }) + '.'));
      }

      // hourly
      var hours = JOS.el('div', 'wx-card');
      hours.appendChild(JOS.el('div', 'wx-card-title', 'Next 24 hours'));
      var strip = JOS.el('div', 'wx-hours scroll');
      var key = c.time.slice(0, 13);
      var start = 0;
      for (var i = 0; i < d.hourly.time.length; i++) {
        if (d.hourly.time[i].slice(0, 13) === key) { start = i; break; }
      }
      for (var h = start; h < Math.min(start + 25, d.hourly.time.length); h++) {
        var cell = JOS.el('div', 'wx-hour');
        cell.appendChild(JOS.el('span', 'wx-h-time', h === start ? 'Now' : hourShort(d.hourly.time[h])));
        var ic = JOS.el('span', 'wx-h-icon');
        ic.innerHTML = icon(d.hourly.weather_code[h], !!d.hourly.is_day[h]);
        cell.appendChild(ic);
        var pr = d.hourly.precipitation_probability ? d.hourly.precipitation_probability[h] : null;
        cell.appendChild(JOS.el('span', 'wx-h-rain', pr >= 20 ? pr + '%' : ''));
        cell.appendChild(JOS.el('b', null, deg(h === start ? c.temperature_2m : d.hourly.temperature_2m[h])));
        strip.appendChild(cell);
      }
      hours.appendChild(strip);
      main.appendChild(hours);

      // 7 days
      var days = JOS.el('div', 'wx-card');
      days.appendChild(JOS.el('div', 'wx-card-title', '7-day forecast'));
      var lo = Math.min.apply(null, d.daily.temperature_2m_min);
      var hi = Math.max.apply(null, d.daily.temperature_2m_max);
      var span = Math.max(1, hi - lo);
      d.daily.time.forEach(function (t, i) {
        var row = JOS.el('div', 'wx-day');
        row.appendChild(JOS.el('span', 'wx-d-name', dayName(t, i)));
        var ic2 = JOS.el('span', 'wx-d-icon');
        ic2.innerHTML = icon(d.daily.weather_code[i], true);
        row.appendChild(ic2);
        var rain = d.daily.precipitation_probability_max ? d.daily.precipitation_probability_max[i] : null;
        row.appendChild(JOS.el('span', 'wx-d-rain', rain >= 20 ? rain + '%' : ''));
        row.appendChild(JOS.el('span', 'wx-d-lo', deg(d.daily.temperature_2m_min[i])));
        var track = JOS.el('span', 'wx-d-bar');
        var fill = JOS.el('i');
        fill.style.left = ((d.daily.temperature_2m_min[i] - lo) / span * 100) + '%';
        fill.style.right = ((hi - d.daily.temperature_2m_max[i]) / span * 100) + '%';
        track.appendChild(fill);
        row.appendChild(track);
        row.appendChild(JOS.el('span', 'wx-d-hi', deg(d.daily.temperature_2m_max[i])));
        days.appendChild(row);
      });
      main.appendChild(days);

      // details
      var grid = JOS.el('div', 'wx-grid');
      function tile(label, value, sub) {
        var t = JOS.el('div', 'wx-tile');
        t.appendChild(JOS.el('span', null, label));
        t.appendChild(JOS.el('b', null, value));
        if (sub) t.appendChild(JOS.el('small', null, sub));
        grid.appendChild(t);
      }
      tile('Feels like', deg(c.apparent_temperature),
        Math.abs(c.apparent_temperature - c.temperature_2m) < 2 ? 'Same as the real temperature' : (c.apparent_temperature < c.temperature_2m ? 'Wind makes it feel colder' : 'Feels warmer'));
      tile('Humidity', Math.round(c.relative_humidity_2m) + '%');
      tile('Wind', Math.round(c.wind_speed_10m) + ' ' + (d.units.wind || 'km/h'));
      tile('Rain chance', (d.daily.precipitation_probability_max ? d.daily.precipitation_probability_max[0] : 0) + '%', 'Today');
      tile('Sunrise', hourLabel(d.daily.sunrise[0]));
      tile('Sunset', hourLabel(d.daily.sunset[0]));
      if (d.daily.uv_index_max) {
        var uv = d.daily.uv_index_max[0];
        tile('UV index', String(Math.round(uv)), uv < 3 ? 'Low' : uv < 6 ? 'Moderate' : uv < 8 ? 'High' : 'Very high');
      }
      main.appendChild(grid);

      var foot = JOS.el('div', 'wx-foot');
      foot.innerHTML = 'Updated ' + JOS.escapeHtml(JOS.formatTime(new Date(entry.time), { suffix: true })) +
        ' · Weather data by <u>Open-Meteo.com</u> (CC BY 4.0)';
      JOS.tap(foot, function () { window.open('https://open-meteo.com/', '_blank'); });
      main.appendChild(foot);
      main.scrollTop = keepScroll;
    }

    function useLocation() {
      JOS.ui.toast('Finding your location...');
      service.locate().then(function (p) {
        service.addPlace(p);
        closePlaces();
        show(true);
      }).catch(function (e) {
        JOS.ui.alert('No location', e.message + ' You can search for a city instead.');
      });
    }

    /* places sheet */
    function openPlaces() {
      sheet.innerHTML = '';
      var head = JOS.el('div', 'wx-sheet-head');
      head.appendChild(JOS.el('b', null, 'Places'));
      var done = JOS.el('button', 'wx-done', 'Done');
      done.type = 'button';
      JOS.tap(done, closePlaces);
      head.appendChild(done);
      sheet.appendChild(head);

      var input = JOS.el('input', 'field');
      input.type = 'search';
      input.placeholder = 'Search a city';
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('autocorrect', 'off');
      sheet.appendChild(input);
      var results = JOS.el('div', 'list wx-results');
      results.style.display = 'none';
      sheet.appendChild(results);

      var scroller = JOS.el('div', 'wx-sheet-body scroll');
      sheet.appendChild(scroller);
      var saved = JOS.el('div', 'list');
      scroller.appendChild(saved);
      scroller.appendChild(JOS.ui.button('Use my location', 'plain', useLocation));
      scroller.appendChild(JOS.ui.section('Unit'));
      scroller.appendChild(JOS.ui.segmented([{ id: 'C', label: '°C  Celsius' }, { id: 'F', label: '°F  Fahrenheit' }], unit(), function (u) {
        JOS.store.set('weather.unit', u);
        renderSaved();
      }));

      function renderSaved() {
        saved.innerHTML = '';
        var list = places();
        if (!list.length) saved.appendChild(JOS.el('div', 'row', 'No places yet.'));
        list.forEach(function (p, i) {
          var c = service.cached(p.id);
          var row = JOS.ui.row({
            label: p.name,
            sub: p.region || '',
            value: c && c.unit === unit() ? deg(c.data.current.temperature_2m) : '',
            onTap: function () {
              JOS.store.set('weather.index', i);
              closePlaces();
              show(false);
            }
          });
          var del = JOS.el('button', 'wx-del', '×');
          del.type = 'button';
          del.setAttribute('aria-label', 'Remove ' + p.name);
          JOS.tap(del, function (e) {
            if (e && e.stopPropagation) e.stopPropagation();
            service.removePlace(p.id);
            renderSaved();
          });
          row.appendChild(del);
          saved.appendChild(row);
        });
      }

      var searchTimer = null;
      var searchToken = 0;
      input.addEventListener('input', function () {
        clearTimeout(searchTimer);
        var q = input.value.trim();
        if (q.length < 2) {
          results.style.display = 'none';
          return;
        }
        searchTimer = setTimeout(function () {
          var t = ++searchToken;
          service.geocode(q).then(function (list) {
            if (t !== searchToken) return;
            results.innerHTML = '';
            results.style.display = '';
            if (!list.length) results.appendChild(JOS.el('div', 'row', 'No city found.'));
            list.forEach(function (p) {
              results.appendChild(JOS.ui.row({
                label: p.name,
                sub: p.region,
                onTap: function () {
                  service.addPlace(p);
                  input.blur();
                  closePlaces();
                  show(false);
                }
              }));
            });
          }).catch(function () {
            if (t !== searchToken) return;
            results.innerHTML = '';
            results.style.display = '';
            results.appendChild(JOS.el('div', 'row', 'Search needs the internet.'));
          });
        }, 350);
      });

      renderSaved();
      sheet.classList.add('open');
    }

    function closePlaces() {
      sheet.classList.remove('open');
      var input = sheet.querySelector('input');
      if (input) input.blur();
      renderDots();
    }

    JOS.tap(placesBtn, openPlaces);
    JOS.tap(refreshBtn, function () { show(true); });

    // swipe left/right between places
    JOS.track(main, {
      start: function (s) {
        if (places().length < 2) return false;
        return !(s.target.closest && s.target.closest('.wx-hours'));
      },
      end: function (s) {
        if (Math.abs(s.dx) < 70 || Math.abs(s.dx) < Math.abs(s.dy) * 1.5) return;
        var list = places();
        var i = JOS.store.get('weather.index', 0) + (s.dx < 0 ? 1 : -1);
        if (i < 0 || i >= list.length) return;
        JOS.store.set('weather.index', i);
        main.scrollTop = 0;
        show(false);
      }
    });

    show(false);
  }

  JOS.registerApp({
    id: 'weather',
    name: 'Weather',
    glyph: 'weather',
    colors: ['#6995B1', '#8FC0D8'],
    header: false,
    fixed: true,
    dark: true,
    render: render
  });
})();
