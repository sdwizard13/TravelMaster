// ===== TravelMaster — java.js =====
// Shared by index.html (Flight Status) and routes.html (Airline Routes).
// APIs used: AirLabs (real-time flights + airline routes) and OpenWeatherMap (current weather)
// NOTE: Do NOT commit your real API keys to a public repo.

const AIR_KEY = '68830392-97c4-4ee8-9159-efe26626441b';
const BASE_URL = 'https://airlabs.co/api/v9';

const WEATHER_KEY = '22c9c21a5bcc432d9e3ba0ce9ed1c849';
const CURRENT_URL = 'https://api.openweathermap.org/data/2.5/weather';

// Holds the full local airport dataset once loaded. Used both for the
// autocomplete dropdown and for looking up an airport's coordinates
// when fetching destination weather.
let airportsList = [];
let airlinesList = [];

// ---------- DOM references (shared by both pages) ----------
const cityFrom = document.querySelector('#city-from');
const cityTo = document.querySelector('#city-to');
const airline = document.querySelector('#airline');

// ---------- Generic fetch helper ----------
async function fetchFlightData(url) {
  try {
    const response = await fetch(url);
    const data = await response.json();
    console.log(data);
    return data;
  } catch (error) {
    console.error('Error fetching flight data:', error);
    throw error;
  }
}

// ---------- Helpers ----------

// Pulls the 3-letter IATA code out of an autocomplete value like
// "San Francisco International (SFO)". Falls back to the raw value
// if no code is found (e.g. if the user typed something themselves).
function extractIataCode(value) {
  const match = value.match(/\(([A-Z]{3})\)\s*$/);
  return match ? match[1] : value.trim();
}

// Airline IATA codes are 2 characters (letters and/or digits, e.g. "AA", "B6", "9W"),
// unlike the 3-letter airport codes above — so this needs its own pattern.
function extractAirlineCode(value) {
  const match = value.match(/\(([A-Z0-9]{2})\)\s*$/);
  return match ? match[1] : value.trim();
}

function getAirlineCode() {
  return airline && airline.value ? extractAirlineCode(airline.value).toUpperCase() : '';
}

function findAirlineByCode(code) {
  return airlinesList.find(a => a.iata_code === code);
}

function findAirportByCode(code) {
  return airportsList.find(a => a.iata_code === code);
}

// AirLabs sometimes returns a bare array (e.g. /flights when... actually all
// endpoints wrap real results as { request, response: [...] }) — normalize
// that into a plain array, or null if the shape is unrecognized.
function unwrapResults(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.response)) return data.response;
  return null;
}

// ---------- Flight Status (index.html) — AirLabs real-time flights ----------
function fetchFlightStatus() {
  const depCode = cityFrom && cityFrom.value ? extractIataCode(cityFrom.value) : '';
  const arrCode = cityTo && cityTo.value ? extractIataCode(cityTo.value) : '';
  const airlineCode = getAirlineCode();

  if (!airlineCode) {
    setMessage('Too many flight results — please add an airline filter to narrow them down.', 'error');
    const flightInfoEl = document.querySelector('#flight-info');
    if (flightInfoEl) flightInfoEl.innerHTML = '';
    return;
  }

  let STATUS_URL = `${BASE_URL}/flights?api_key=${AIR_KEY}`;
  if (depCode) STATUS_URL += `&dep_iata=${depCode}`;
  if (arrCode) STATUS_URL += `&arr_iata=${arrCode}`;
  if (airlineCode) STATUS_URL += `&airline_iata=${airlineCode}`;

  return fetchFlightData(STATUS_URL).then(data => {
    displayFlightResults(data, 'Flight Status');
    fetchDestinationWeather();
  });
}

// ---------- Airline Routes (routes.html) — AirLabs Routes DB ----------
function fetchAirlineRoutesSearch() {
  const airlineCode = getAirlineCode();
  if (!airlineCode) {
    setMessage('Please enter an airline code first.', 'error');
    return;
  }

  const depCode = cityFrom && cityFrom.value ? extractIataCode(cityFrom.value) : '';
  const arrCode = cityTo && cityTo.value ? extractIataCode(cityTo.value) : '';

  let ROUTES_URL = `${BASE_URL}/routes?api_key=${AIR_KEY}&airline_iata=${airlineCode}`;
  if (depCode) ROUTES_URL += `&dep_iata=${depCode}`;
  if (arrCode) ROUTES_URL += `&arr_iata=${arrCode}`;

  return fetchFlightData(ROUTES_URL).then(data => {
    displayFlightResults(data, 'Airline Routes');
  });
}

// ---------- Destination weather (index.html only) — OpenWeatherMap by coordinates ----------
function fetchDestinationWeather() {
  const weatherInfoEl = document.querySelector('#weather-info');
  if (!weatherInfoEl) return; // this page has no weather section (e.g. routes.html)

  const toValue = cityTo && cityTo.value ? cityTo.value.trim() : '';
  if (!toValue) {
    console.log('No destination city entered — skipping weather lookup.');
    return;
  }

  const code = extractIataCode(toValue);
  const airportMatch = findAirportByCode(code);
  if (!airportMatch || !airportMatch.lat || !airportMatch.lng) {
    console.warn('Could not find coordinates for destination airport:', toValue);
    return;
  }

  const WEATHER_URL = `${CURRENT_URL}?lat=${airportMatch.lat}&lon=${airportMatch.lng}&appid=${WEATHER_KEY}&units=imperial`;
  return fetch(WEATHER_URL)
    .then(response => response.json())
    .then(data => {
      console.log('Weather data:', data);
      displayWeatherResults(data);
      return data;
    })
    .catch(error => console.error('Error fetching weather data:', error));
}

// ---------- Display functions ----------

const WEEKDAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

// AirLabs returns "days" as either a comma-separated list of 3-letter day
// abbreviations (e.g. "fri,mon,sat,sun,thu,tue,wed") or an array of those
// same abbreviations, sorted alphabetically. Reorder into actual weekday
// order; if any entry isn't a recognized abbreviation, just leave it as
// given (alphabetical) rather than showing nothing.
function formatOperatingDays(days) {
  if (!days) return '';

  const rawList = Array.isArray(days) ? days : String(days).split(',');
  const dayNames = rawList.map(day => String(day).trim().toLowerCase());

  if (dayNames.some(day => !WEEKDAY_ORDER.includes(day))) {
    return dayNames.join(', ');
  }

  return dayNames
    .sort((a, b) => WEEKDAY_ORDER.indexOf(a) - WEEKDAY_ORDER.indexOf(b))
    .join(', ');
}

// AirLabs returns a plain array on success, e.g. [{...}, {...}],
// or { error: { message, code } } on failure.
function displayFlightResults(data, label) {
  const flightInfoEl = document.querySelector('#flight-info');
  if (!flightInfoEl) return;

  if (data.error) {
    setMessage(`${label} request failed: ${data.error.message}`, 'error');
    flightInfoEl.innerHTML = '';
    return;
  }

  const results = unwrapResults(data);
  if (!results || results.length === 0) {
    flightInfoEl.innerHTML = `<p>No ${label.toLowerCase()} results found.</p>`;
    setMessage(`${label}: no results found.`, 'info');
    return;
  }

  setMessage(`${label} loaded.`, 'success');
  const isStatusPage = label === 'Flight Status';
  const lastColumnHeader = isStatusPage ? 'Status' : 'Operating Days';
  const rows = results.map(item => `
    <tr>
      <td>${item.airline_iata || '—'}</td>
      <td>${item.dep_iata || '—'}</td>
      <td>${item.arr_iata || '—'}</td>
      <td>${item.flight_number || '—'}</td>
      <td>${item.aircraft_icao || '—'}</td>
      <td>${isStatusPage ? (item.status || '—') : (formatOperatingDays(item.days) || '—')}</td>
      ${isStatusPage ? '' : `<td>${item.dep_time || '—'}</td>`}
    </tr>`).join('');

  flightInfoEl.innerHTML = `
    <h3>${label}</h3>
    <table class="table table-striped table-bordered align-middle">
      <thead>
        <tr>
          <th>Airline</th>
          <th>From</th>
          <th>To</th>
          <th>Flight #</th>
          <th>Aircraft</th>
          <th>${lastColumnHeader}</th>
          ${isStatusPage ? '' : '<th>Departure Time</th>'}
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function getWeatherImage(condition) {
    const map = {
    Clear: 'sunny.jpg',
    Clouds: 'cloudy.jpg',
    Rain: 'rainy.jpg',
    Drizzle: 'rainy.jpg',
    Thunderstorm: 'rainy.jpg',
    };
    return map[condition] || 'background.jpeg'; // fallback
}

function displayWeatherResults(data) {
  const weatherInfoEl = document.querySelector('#weather-info');
  if (!weatherInfoEl) return;

  if (!data || data.cod !== 200) {
    weatherInfoEl.innerHTML = `<p>Weather lookup failed: ${data && data.message ? data.message : 'unknown error'}</p>`;
    return;
  }

  const image = getWeatherImage(data.weather[0].main);

  weatherInfoEl.innerHTML = `
    <div class="weather-text">
      <h3>Weather in ${data.name}</h3>
      <p>${data.weather[0].main} — ${data.weather[0].description}</p>
      <p>Temperature: ${Math.round(data.main.temp)}°F</p>
    </div>
    <img src="./assets/${image}" alt="${data.weather[0].main}">
  `;
}



function setMessage(text, type = 'info') {
  const messageEl = document.querySelector('#message');
  if (!messageEl) return;
  messageEl.textContent = text;
  messageEl.className = type === 'error' ? 'text-danger' : 'text-success';
}

// ---------- Live data loader (paginates until AirLabs returns an empty page) ----------
async function loadFullDataset(endpoint, maxPages, pageSize = 100) {
  let allItems = [];
  let offset = 0;
  for (let pageNum = 0; pageNum < maxPages; pageNum++) {
    const url = `${BASE_URL}/${endpoint}?api_key=${AIR_KEY}&limit=${pageSize}&offset=${offset}`;
    const data = await fetchFlightData(url);
    if (data && data.error) {
      throw new Error(data.error.message || `AirLabs ${endpoint} request failed`);
    }
    const page = unwrapResults(data);
    if (!page || page.length === 0) break;
    allItems = allItems.concat(page);
    // If the page came back shorter than requested, it's the last page.
    // If it came back longer, this endpoint ignored limit/offset entirely
    // and handed back its whole table in one shot — either way, stop here
    // instead of re-requesting (and re-counting against the API cap).
    if (page.length !== pageSize) break;
    offset += pageSize;
  }
  return allItems;
}

// ---------- Local cache (avoids re-fetching the full dataset on every page load) ----------
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 1 day

function getCachedDataset(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed.timestamp || !Array.isArray(parsed.data)) return null;
    if (Date.now() - parsed.timestamp > CACHE_MAX_AGE_MS) return null; // stale — fetch fresh
    return parsed.data;
  } catch (error) {
    console.warn(`Could not read cache for "${key}":`, error);
    return null;
  }
}

function setCachedDataset(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify({ timestamp: Date.now(), data }));
    return true;
  } catch (error) {
    // Quota exceeded or storage disabled — not fatal, just means no caching this time.
    console.warn(`Could not save cache for "${key}" — continuing without it:`, error);
    return false;
  }
}

// ---------- Airport autocomplete (live from AirLabs, cached for 24 hours) ----------
async function populateAirportOptions() {
  const datalist = document.querySelector('#airport-options');
  if (!datalist) return; // page doesn't use airport autocomplete

  const cacheKey = 'travelmaster_airports';
  let airports = getCachedDataset(cacheKey);

  if (airports) {
    console.log(`Loaded ${airports.length} airports from cache — no API calls used.`);
  } else {
    try {
      airports = await loadFullDataset('airports', 100);
      if (airports.length === 0) {
        console.error('Airport dataset came back empty — not caching, will retry on next load.');
        return;
      }
      // Only keep the fields we actually use — the full AirLabs records are
      // too large to fit in localStorage's quota for a dataset this size.
      airports = airports.map(a => ({ name: a.name, iata_code: a.iata_code, lat: a.lat, lng: a.lng }));
      const cached = setCachedDataset(cacheKey, airports);
      console.log(`Loaded ${airports.length} airports live from AirLabs${cached ? ' and cached them' : ' (not cached — will refetch next load)'}.`);
    } catch (error) {
      console.error('Error loading live airport data:', error);
      return;
    }
  }

  airportsList = airports;
  airports.forEach(airport => {
    if (!airport.iata_code || !airport.name) return; // skip incomplete entries
    const option = document.createElement('option');
    option.value = `${airport.name} (${airport.iata_code})`;
    datalist.appendChild(option);
  });
}

// ---------- Airline autocomplete (live from AirLabs, cached for 24 hours) ----------
async function populateAirlineOptions() {
  const datalist = document.querySelector('#airline-options');
  if (!datalist) return; // page doesn't use airline autocomplete

  const cacheKey = 'travelmaster_airlines';
  let airlines = getCachedDataset(cacheKey);

  if (airlines) {
    console.log(`Loaded ${airlines.length} airlines from cache — no API calls used.`);
  } else {
    try {
      airlines = await loadFullDataset('airlines', 150);
      if (airlines.length === 0) {
        console.error('Airline dataset came back empty — not caching, will retry on next load.');
        return;
      }
      airlines = airlines.map(a => ({ name: a.name, iata_code: a.iata_code }));
      const cached = setCachedDataset(cacheKey, airlines);
      console.log(`Loaded ${airlines.length} airlines live from AirLabs${cached ? ' and cached them' : ' (not cached — will refetch next load)'}.`);
    } catch (error) {
      console.error('Error loading live airline data:', error);
      return;
    }
  }

  airlinesList = airlines;
  airlines.forEach(a => {
    if (!a.iata_code || !a.name) return; // skip incomplete entries
    const option = document.createElement('option');
    option.value = `${a.name} (${a.iata_code})`;
    datalist.appendChild(option);
  });
}

// ---------- Init ----------
populateAirportOptions();
populateAirlineOptions();

document.querySelectorAll('.btn').forEach(button => {
  button.addEventListener('click', function () {
    console.log(`Button clicked: ${this.textContent}`);
  });
});

// Wire up whichever form actually exists on this page
const statusForm = document.querySelector('#status-form');
if (statusForm) {
  statusForm.addEventListener('submit', function (event) {
    event.preventDefault();
    fetchFlightStatus();
  });
}

const routesForm = document.querySelector('#routes-form');
if (routesForm) {
  routesForm.addEventListener('submit', function (event) {
    event.preventDefault();
    fetchAirlineRoutesSearch();
  });
}