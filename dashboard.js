/**
 * Pakistan Fire Alerts Dashboard — Application Logic
 * Powered by ApexCharts & Leaflet.js
 * Redesigned to match CanopyGuard Deforestation Dashboard patterns
 */

// --- State Management ---
let state = {
    filters: {
        province: 'all',
        district: 'all',
        yearStart: 2018,
        yearEnd: 2026,
        specificDate: null,
        confidence: ['h', 'n', 'l'],
        minFrp: 0,
        minBrightness: 290
    },
    sorting: {
        column: 'date',
        direction: 'desc'
    },
    searchQuery: '',
    pagination: {
        currentPage: 1,
        pageSize: 10
    },
    filteredData: [],
    allYears: [],
    provinces: {},
    charts: {
        trend: null,
        province: null,
        matrix: null,
        district: null,
        confidence: null
    },
    map: null,
    markerCluster: null,
    heatLayer: null,
    mapMode: 'cluster'
};

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    if (!window.FIRE_DATA || !window.FIRE_DATA_KEYS) {
        document.querySelector('.loading-text').innerText = 'Error: Fire data not found!';
        return;
    }

    // 1. Extract unique metadata from data
    extractMetadata();

    // 2. Setup filter options in DOM
    setupFilterDOM();

    // 3. Initialize Map
    initMap();

    // 4. Initialize Charts
    initCharts();

    // 5. Setup Event Listeners
    setupEventListeners();

    // 6. First Render
    updateDashboard();

    // 7. Hide loader
    setTimeout(() => {
        document.getElementById('loading-overlay').classList.add('hidden');
    }, 600);
});

// =========================================
// Metadata Extraction
// =========================================
function extractMetadata() {
    const data = window.FIRE_DATA;
    const yearsSet = new Set();
    const provinceMap = {};

    data.forEach(d => {
        const yr = parseInt(d[2].substring(0, 4));
        yearsSet.add(yr);

        const prov = d[8];
        const dist = d[9];
        if (!provinceMap[prov]) provinceMap[prov] = new Set();
        provinceMap[prov].add(dist);
    });

    state.allYears = Array.from(yearsSet).sort((a, b) => a - b);

    state.provinces = {};
    Object.keys(provinceMap).sort().forEach(p => {
        state.provinces[p] = Array.from(provinceMap[p]).sort();
    });

    // Set default year range
    if (state.allYears.length > 0) {
        state.filters.yearStart = state.allYears[0];
        state.filters.yearEnd = state.allYears[state.allYears.length - 1];
    }
}

// =========================================
// DOM Setup for Filters
// =========================================
function setupFilterDOM() {
    const provinceSelect = document.getElementById('province-select');
    const yearStartSelect = document.getElementById('year-start');
    const yearEndSelect = document.getElementById('year-end');

    // Populate Provinces
    Object.keys(state.provinces).forEach(prov => {
        const opt = document.createElement('option');
        opt.value = prov;
        opt.textContent = prov;
        provinceSelect.appendChild(opt);
    });

    // Populate Years
    state.allYears.forEach(year => {
        const startOpt = document.createElement('option');
        startOpt.value = year;
        startOpt.textContent = year;
        yearStartSelect.appendChild(startOpt);

        const endOpt = document.createElement('option');
        endOpt.value = year;
        endOpt.textContent = year;
        yearEndSelect.appendChild(endOpt);
    });

    yearStartSelect.value = state.filters.yearStart;
    yearEndSelect.value = state.filters.yearEnd;
}

// Update district dropdown based on selected province
function updateDistrictDropdown() {
    const districtSelect = document.getElementById('district-select');
    districtSelect.innerHTML = '<option value="all">All Districts</option>';

    const selectedProv = state.filters.province;

    if (selectedProv !== 'all' && state.provinces[selectedProv]) {
        state.provinces[selectedProv].forEach(dist => {
            const opt = document.createElement('option');
            opt.value = dist;
            opt.textContent = dist;
            districtSelect.appendChild(opt);
        });
    }

    state.filters.district = 'all';
}

// =========================================
// Event Listeners
// =========================================
function setupEventListeners() {
    // Province filter
    document.getElementById('province-select').addEventListener('change', (e) => {
        state.filters.province = e.target.value;
        updateDistrictDropdown();
        state.pagination.currentPage = 1;
        updateDashboard();
    });

    // District filter
    document.getElementById('district-select').addEventListener('change', (e) => {
        state.filters.district = e.target.value;
        state.pagination.currentPage = 1;
        updateDashboard();
    });

    // Year range filters
    document.getElementById('year-start').addEventListener('change', (e) => {
        const val = parseInt(e.target.value);
        if (val > state.filters.yearEnd) {
            alert('Start year cannot be after End year!');
            e.target.value = state.filters.yearStart;
            return;
        }
        state.filters.yearStart = val;
        state.pagination.currentPage = 1;
        updateDashboard();
    });

    document.getElementById('year-end').addEventListener('change', (e) => {
        const val = parseInt(e.target.value);
        if (val < state.filters.yearStart) {
            alert('End year cannot be before Start year!');
            e.target.value = state.filters.yearEnd;
            return;
        }
        state.filters.yearEnd = val;
        state.pagination.currentPage = 1;
        updateDashboard();
    });

    // Confidence pill toggles
    document.querySelectorAll('#filter-confidence input').forEach(input => {
        const label = input.closest('label');
        input.addEventListener('change', () => {
            if (input.checked) {
                label.classList.add('checked');
            } else {
                label.classList.remove('checked');
            }
            // Rebuild confidence filter array
            state.filters.confidence = Array.from(
                document.querySelectorAll('#filter-confidence input:checked')
            ).map(i => i.value);
            state.pagination.currentPage = 1;
            updateDashboard();
        });
    });

    // FRP Slider
    const frpSlider = document.getElementById('frp-slider');
    const frpVal = document.getElementById('frp-val');
    frpSlider.addEventListener('input', (e) => {
        frpVal.textContent = `${e.target.value} MW`;
        state.filters.minFrp = parseFloat(e.target.value);
    });
    frpSlider.addEventListener('change', () => {
        state.pagination.currentPage = 1;
        updateDashboard();
    });

    // Brightness Slider
    const brightSlider = document.getElementById('bright-slider');
    const brightVal = document.getElementById('bright-val');
    brightSlider.addEventListener('input', (e) => {
        brightVal.textContent = `${e.target.value} K`;
        state.filters.minBrightness = parseFloat(e.target.value);
    });
    brightSlider.addEventListener('change', () => {
        state.pagination.currentPage = 1;
        updateDashboard();
    });

    // Date Search
    const dateInput = document.getElementById('date-search');
    const dateClearBtn = document.getElementById('date-clear');

    dateInput.addEventListener('change', (e) => {
        const val = e.target.value; // YYYY-MM-DD or empty
        state.filters.specificDate = val || null;
        dateClearBtn.classList.toggle('visible', !!val);
        state.pagination.currentPage = 1;
        updateDashboard();
    });

    dateClearBtn.addEventListener('click', () => {
        dateInput.value = '';
        state.filters.specificDate = null;
        dateClearBtn.classList.remove('visible');
        state.pagination.currentPage = 1;
        updateDashboard();
    });

    // Table Sorting selector (sidebar)
    document.getElementById('table-sort-by').addEventListener('change', (e) => {
        const val = e.target.value;
        const parts = val.split('-');
        state.sorting.direction = parts.pop();
        state.sorting.column = parts.join('-');
        updateTableSortHeadersDOM();
        renderTable();
    });

    // Search Box
    document.getElementById('table-search').addEventListener('input', (e) => {
        state.searchQuery = e.target.value.toLowerCase().trim();
        state.pagination.currentPage = 1;
        renderTable();
    });

    // Table Header Clicks for Sorting
    document.querySelectorAll('.data-table th.sortable').forEach(th => {
        th.addEventListener('click', () => {
            const col = th.getAttribute('data-sort');
            if (state.sorting.column === col) {
                state.sorting.direction = state.sorting.direction === 'asc' ? 'desc' : 'asc';
            } else {
                state.sorting.column = col;
                state.sorting.direction = 'desc';
            }

            // Sync sidebar select
            const sortSelect = document.getElementById('table-sort-by');
            const optVal = `${state.sorting.column}-${state.sorting.direction}`;
            // Only sync if the option exists
            const optExists = Array.from(sortSelect.options).some(o => o.value === optVal);
            if (optExists) sortSelect.value = optVal;

            updateTableSortHeadersDOM();
            renderTable();
        });
    });

    // Export Data Button
    document.getElementById('btn-export').addEventListener('click', exportCSV);

    // Map mode togglers
    document.getElementById('toggle-cluster').addEventListener('click', () => {
        if (state.mapMode === 'cluster') return;
        state.mapMode = 'cluster';
        document.getElementById('toggle-cluster').classList.add('active');
        document.getElementById('toggle-heat').classList.remove('active');
        state.map.removeLayer(state.heatLayer);
        state.map.addLayer(state.markerCluster);
        updateMap();
    });

    document.getElementById('toggle-heat').addEventListener('click', () => {
        if (state.mapMode === 'heat') return;
        state.mapMode = 'heat';
        document.getElementById('toggle-heat').classList.add('active');
        document.getElementById('toggle-cluster').classList.remove('active');
        state.map.removeLayer(state.markerCluster);
        state.map.addLayer(state.heatLayer);
        updateMap();
    });
}

// Sync CSS classes on table headers based on sorting state
function updateTableSortHeadersDOM() {
    document.querySelectorAll('.data-table th.sortable').forEach(th => {
        const col = th.getAttribute('data-sort');
        const icon = th.querySelector('i');

        if (state.sorting.column === col) {
            th.classList.add('active-sort');
            icon.className = state.sorting.direction === 'asc'
                ? 'fa-solid fa-sort-amount-up th-sort-icon'
                : 'fa-solid fa-sort-amount-down-alt th-sort-icon';
        } else {
            th.classList.remove('active-sort');
            icon.className = 'fa-solid fa-sort th-sort-icon';
        }
    });
}

// =========================================
// Leaflet Map
// =========================================
function initMap() {
    state.map = L.map('map', {
        center: [30.3753, 69.3451],
        zoom: 5,
        zoomControl: true,
        preferCanvas: true
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: 'abcd',
        maxZoom: 20
    }).addTo(state.map);

    state.markerCluster = L.markerClusterGroup({
        chunkedLoading: true,
        maxClusterRadius: 50,
        showCoverageOnHover: false
    });

    state.heatLayer = L.heatLayer([], {
        radius: 15,
        blur: 10,
        maxZoom: 10,
        gradient: {
            0.2: '#3b82f6',
            0.4: '#06b6d4',
            0.6: '#f59e0b',
            0.8: '#f97316',
            1.0: '#ef4444'
        }
    });

    state.map.addLayer(state.markerCluster);
}

function updateMap() {
    const fd = state.filteredData;

    if (state.mapMode === 'cluster') {
        state.markerCluster.clearLayers();

        // For performance, sample if > 10000 points
        const displayData = fd.length > 10000
            ? fd.filter((_, i) => i % Math.ceil(fd.length / 10000) === 0)
            : fd;

        const markers = [];
        displayData.forEach(d => {
            const frp = d[5];
            let color = '#f59e0b'; // low
            if (frp > 15) color = '#ef4444'; // extreme
            else if (frp > 5) color = '#f97316'; // high

            const marker = L.circleMarker([d[0], d[1]], {
                radius: 5,
                fillColor: color,
                color: '#000',
                weight: 0.8,
                opacity: 0.8,
                fillOpacity: 0.6
            });

            marker.bindPopup(createPopupHtml(d), { closeButton: false });
            markers.push(marker);
        });

        state.markerCluster.addLayers(markers);
    } else {
        // For performance, sample if > 15000 points
        const displayData = fd.length > 15000
            ? fd.filter((_, i) => i % Math.ceil(fd.length / 15000) === 0)
            : fd;

        const heatPoints = displayData.map(d => [d[0], d[1], Math.min(d[5] / 10, 1.0)]);
        state.heatLayer.setLatLngs(heatPoints);
    }
}

function createPopupHtml(d) {
    const confText = d[6] === 'h' ? 'High' : (d[6] === 'n' ? 'Nominal' : 'Low');
    const badgeClass = d[6] === 'h' ? 'badge-high' : (d[6] === 'n' ? 'badge-nominal' : 'badge-low');

    return `
        <div class="map-popup-title">Fire Alert — ${d[9]}</div>
        <div class="map-popup-grid">
            <span class="label">Province:</span>
            <span class="value">${d[8]}</span>
            
            <span class="label">Date:</span>
            <span class="value">${d[2]}</span>
            
            <span class="label">Coordinates:</span>
            <span class="value">${d[0].toFixed(4)}, ${d[1].toFixed(4)}</span>
            
            <span class="label">FRP:</span>
            <span class="value fire">${d[5].toFixed(2)} MW</span>
            
            <span class="label">Brightness:</span>
            <span class="value">${d[3].toFixed(1)} K</span>
            
            <span class="label">Bright T31:</span>
            <span class="value">${d[4].toFixed(1)} K</span>
            
            <span class="label">Confidence:</span>
            <span class="badge ${badgeClass}">${confText}</span>
        </div>
    `;
}

// =========================================
// ApexCharts Initialization
// =========================================
function initCharts() {
    const commonChartOptions = {
        theme: { mode: 'dark' },
        chart: {
            foreColor: '#8b949e',
            background: 'transparent',
            toolbar: { show: false },
            fontFamily: 'Inter, sans-serif'
        },
        grid: {
            borderColor: '#21262d',
            strokeDashArray: 4
        },
        tooltip: { theme: 'dark' }
    };

    // Trend chart is created fresh in updateTrendChart()
    // (destroy-and-recreate pattern for reliable axis update)

    // Province chart is created fresh in updateProvinceChart()
    // (destroy-and-recreate pattern for reliable category label rendering)

    // Heatmap matrix is created fresh in updateHeatmapMatrix()
    // (destroy-and-recreate pattern for reliable year column update)

    // District chart is created fresh in updateDistrictChart()
    // (destroy-and-recreate pattern for reliable category label rendering)

    // 5. Confidence Breakdown Chart (Donut)
    state.charts.confidence = new ApexCharts(document.getElementById('chart-confidence'), {
        ...commonChartOptions,
        chart: {
            ...commonChartOptions.chart,
            type: 'donut',
            height: '100%'
        },
        colors: ['#ef4444', '#f59e0b', '#10b981'],
        labels: ['High', 'Nominal', 'Low'],
        series: [0, 0, 0],
        plotOptions: {
            pie: {
                donut: {
                    size: '65%',
                    labels: {
                        show: true,
                        total: {
                            show: true,
                            label: 'Total',
                            color: '#8b949e',
                            formatter: (w) => w.globals.seriesTotals.reduce((a, b) => a + b, 0).toLocaleString()
                        }
                    }
                }
            }
        },
        dataLabels: {
            enabled: true,
            formatter: (val) => `${val.toFixed(1)}%`
        },
        legend: {
            position: 'bottom',
            labels: { colors: '#8b949e' }
        },
        stroke: { width: 0 }
    });
    state.charts.confidence.render();
}

// =========================================
// Dashboard Update (Core Pipeline)
// =========================================
function updateDashboard() {
    const data = window.FIRE_DATA;
    const { province, district, yearStart, yearEnd, confidence, minFrp, minBrightness } = state.filters;

    const specificDate = state.filters.specificDate;

    state.filteredData = data.filter(d => {
        const yr = parseInt(d[2].substring(0, 4));
        if (yr < yearStart || yr > yearEnd) return false;
        if (specificDate && d[2] !== specificDate) return false;
        if (province !== 'all' && d[8] !== province) return false;
        if (district !== 'all' && d[9] !== district) return false;
        if (!confidence.includes(d[6])) return false;
        if (d[5] < minFrp) return false;
        if (d[3] < minBrightness) return false;
        return true;
    });

    calculateKPIs();
    updateTrendChart();
    updateProvinceChart();
    updateHeatmapMatrix();
    updateDistrictChart();
    updateConfidenceChart();
    updateMap();
    renderTable();
}

// =========================================
// KPI Calculations
// =========================================
function calculateKPIs() {
    const fd = state.filteredData;
    const count = fd.length;

    if (count === 0) {
        document.getElementById('val-total-fires').textContent = '0';
        document.getElementById('val-total-fires-sub').textContent = 'No matching alerts';
        document.getElementById('val-max-frp').textContent = '0.0 MW';
        document.getElementById('val-max-frp-sub').textContent = 'No data';
        document.getElementById('val-avg-brightness').textContent = '0.0 K';
        document.getElementById('val-avg-brightness-sub').textContent = 'No data';
        document.getElementById('val-top-province').textContent = 'N/A';
        document.getElementById('val-top-province-sub').textContent = 'No data';
        return;
    }

    let maxFrp = 0;
    let sumBright = 0;
    const provCounts = {};

    fd.forEach(d => {
        if (d[5] > maxFrp) maxFrp = d[5];
        sumBright += d[3];
        provCounts[d[8]] = (provCounts[d[8]] || 0) + 1;
    });

    const avgBright = sumBright / count;

    let topProv = 'N/A';
    let topCount = 0;
    for (const prov in provCounts) {
        if (provCounts[prov] > topCount) {
            topCount = provCounts[prov];
            topProv = prov;
        }
    }

    document.getElementById('val-total-fires').textContent = count.toLocaleString();
    document.getElementById('val-total-fires-sub').textContent = `Across ${Object.keys(provCounts).length} provinces`;
    document.getElementById('val-max-frp').textContent = `${maxFrp.toFixed(1)} MW`;
    document.getElementById('val-max-frp-sub').textContent = 'Peak fire radiative power';
    document.getElementById('val-avg-brightness').textContent = `${avgBright.toFixed(1)} K`;
    document.getElementById('val-avg-brightness-sub').textContent = 'Mean brightness temperature';
    document.getElementById('val-top-province').textContent = topProv;
    document.getElementById('val-top-province-sub').textContent = `${topCount.toLocaleString()} alerts`;
}

// =========================================
// Chart Updates
// =========================================

// Chart 1: Yearly Trend
function updateTrendChart() {
    const dataMap = {};
    for (let y = state.filters.yearStart; y <= state.filters.yearEnd; y++) {
        dataMap[y] = 0;
    }

    state.filteredData.forEach(d => {
        const yr = parseInt(d[2].substring(0, 4));
        if (dataMap[yr] !== undefined) dataMap[yr]++;
    });

    const years = Object.keys(dataMap).sort();
    const values = years.map(y => dataMap[y]);

    // Destroy and recreate to guarantee axis and tooltip update
    if (state.charts.trend) {
        state.charts.trend.destroy();
        state.charts.trend = null;
    }

    state.charts.trend = new ApexCharts(document.getElementById('chart-yearly-trend'), {
        theme: { mode: 'dark' },
        chart: {
            foreColor: '#8b949e',
            background: 'transparent',
            toolbar: { show: false },
            fontFamily: 'Inter, sans-serif',
            type: 'area',
            height: '100%',
            animations: { enabled: false }
        },
        grid: { borderColor: '#21262d', strokeDashArray: 4 },
        colors: ['#f97316'],
        fill: {
            type: 'gradient',
            gradient: {
                shadeIntensity: 1,
                opacityFrom: 0.45,
                opacityTo: 0.05,
                stops: [0, 90, 100]
            }
        },
        stroke: { curve: 'smooth', width: 3 },
        dataLabels: { enabled: false },
        series: [{ name: 'Fire Count', data: values }],
        xaxis: {
            categories: years,
            title: { text: 'Year' },
            labels: { rotate: -45 }
        },
        yaxis: {
            title: { text: 'Number of Fires' },
            labels: {
                formatter: (val) => {
                    const n = Number(val);
                    if (isNaN(n)) return val;
                    return n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : Math.round(n).toLocaleString();
                }
            }
        },
        tooltip: {
            theme: 'dark',
            y: {
                formatter: (val) => `${Number(val).toLocaleString()} fires`
            }
        }
    });
    state.charts.trend.render();
}

// Chart 2: Province Comparison
function updateProvinceChart() {
    const dataMap = {};

    state.filteredData.forEach(d => {
        dataMap[d[8]] = (dataMap[d[8]] || 0) + 1;
    });

    const sortedProvinces = Object.keys(dataMap).sort((a, b) => dataMap[b] - dataMap[a]);
    const values = sortedProvinces.map(p => dataMap[p]);

    // Destroy and recreate to guarantee category label update
    if (state.charts.province) {
        state.charts.province.destroy();
        state.charts.province = null;
    }

    const provinceChartOptions = {
        theme: { mode: 'dark' },
        chart: {
            foreColor: '#8b949e',
            background: 'transparent',
            toolbar: { show: false },
            fontFamily: 'Inter, sans-serif',
            type: 'bar',
            height: '100%',
            animations: { enabled: false }
        },
        grid: { borderColor: '#21262d', strokeDashArray: 4 },
        tooltip: {
            theme: 'dark',
            y: { formatter: (val) => `${Number(val).toLocaleString()} fires` }
        },
        colors: ['#ef4444'],
        plotOptions: { bar: { borderRadius: 4, horizontal: true, barHeight: '60%' } },
        dataLabels: { enabled: false },
        series: [{ name: 'Fire Count', data: values }],
        xaxis: {
            categories: sortedProvinces,
            title: { text: 'Number of Fires' },
            tickAmount: 5,
            labels: {
                formatter: (val) => {
                    const n = Number(val);
                    if (isNaN(n)) return val;
                    return n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : Math.round(n).toLocaleString();
                }
            }
        },
        yaxis: {
            labels: { maxWidth: 200, style: { fontSize: '12px' } }
        }
    };

    state.charts.province = new ApexCharts(document.getElementById('chart-province'), provinceChartOptions);
    state.charts.province.render();
}

// Chart 3: Intensity Heatmap Matrix (Year × FRP Bracket)
function updateHeatmapMatrix() {
    const frpBrackets = [
        { label: '50+ MW', min: 50, max: Infinity },
        { label: '15-50 MW', min: 15, max: 50 },
        { label: '5-15 MW', min: 5, max: 15 },
        { label: '1-5 MW', min: 1, max: 5 },
        { label: '0-1 MW', min: 0, max: 1 }
    ];

    const years = [];
    for (let y = state.filters.yearStart; y <= state.filters.yearEnd; y++) {
        years.push(String(y));
    }

    // Initialize matrix
    const matrix = {};
    frpBrackets.forEach(b => {
        matrix[b.label] = {};
        years.forEach(y => { matrix[b.label][y] = 0; });
    });

    state.filteredData.forEach(d => {
        const yr = String(parseInt(d[2].substring(0, 4)));
        const frp = d[5];

        for (const b of frpBrackets) {
            if (frp >= b.min && frp < b.max) {
                if (matrix[b.label] && matrix[b.label][yr] !== undefined) {
                    matrix[b.label][yr]++;
                }
                break;
            }
        }
    });

    const series = frpBrackets.map(b => ({
        name: b.label,
        data: years.map(y => ({ x: y, y: matrix[b.label][y] }))
    }));

    // Destroy and recreate to guarantee year columns update correctly
    if (state.charts.matrix) {
        state.charts.matrix.destroy();
        state.charts.matrix = null;
    }

    state.charts.matrix = new ApexCharts(document.getElementById('chart-heatmap-matrix'), {
        theme: { mode: 'dark' },
        chart: {
            foreColor: '#8b949e',
            background: 'transparent',
            toolbar: { show: false },
            fontFamily: 'Inter, sans-serif',
            type: 'heatmap',
            height: '100%',
            animations: { enabled: false }
        },
        grid: { borderColor: '#21262d', strokeDashArray: 4 },
        dataLabels: { enabled: false },
        colors: ['#f97316'],
        plotOptions: {
            heatmap: {
                radius: 2,
                enableShades: true,
                shadeIntensity: 0.5,
                colorScale: {
                    ranges: [
                        { from: 0, to: 0, color: '#161b22', name: 'No Fires' },
                        { from: 1, to: 50, color: '#1e3a2f', name: 'Very Low (<50)' },
                        { from: 51, to: 200, color: '#f59e0b', name: 'Low (51-200)' },
                        { from: 201, to: 1000, color: '#f97316', name: 'Moderate (201-1000)' },
                        { from: 1001, to: 100000, color: '#ef4444', name: 'Severe (>1000)' }
                    ]
                }
            }
        },
        series: series,
        xaxis: {
            type: 'category',
            title: { text: 'Year' },
            labels: { rotate: -45 }
        },
        yaxis: {
            title: { text: 'FRP Intensity Bracket' }
        },
        tooltip: {
            theme: 'dark',
            y: {
                formatter: (val) => `${Number(val).toLocaleString()} fire alerts`
            }
        }
    });
    state.charts.matrix.render();
}

// Chart 4: Top 10 Districts
function updateDistrictChart() {
    const dataMap = {};

    state.filteredData.forEach(d => {
        const key = d[9];
        dataMap[key] = (dataMap[key] || 0) + 1;
    });

    const sortedDistricts = Object.keys(dataMap)
        .sort((a, b) => dataMap[b] - dataMap[a])
        .slice(0, 10);

    const values = sortedDistricts.map(d => dataMap[d]);

    // Destroy and recreate to guarantee category label update
    if (state.charts.district) {
        state.charts.district.destroy();
        state.charts.district = null;
    }

    const districtChartOptions = {
        theme: { mode: 'dark' },
        chart: {
            foreColor: '#8b949e',
            background: 'transparent',
            toolbar: { show: false },
            fontFamily: 'Inter, sans-serif',
            type: 'bar',
            height: '100%',
            animations: { enabled: false }
        },
        grid: { borderColor: '#21262d', strokeDashArray: 4 },
        tooltip: {
            theme: 'dark',
            y: { formatter: (val) => `${Number(val).toLocaleString()} fires` }
        },
        colors: ['#f59e0b'],
        plotOptions: { bar: { borderRadius: 4, horizontal: true, barHeight: '70%' } },
        dataLabels: { enabled: false },
        series: [{ name: 'Fire Count', data: values }],
        xaxis: {
            categories: sortedDistricts,
            title: { text: 'Number of Fires' },
            tickAmount: 5,
            labels: {
                formatter: (val) => {
                    const n = Number(val);
                    if (isNaN(n)) return val;
                    return n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : Math.round(n).toLocaleString();
                }
            }
        },
        yaxis: {
            labels: { maxWidth: 200, style: { fontSize: '12px' } }
        }
    };

    state.charts.district = new ApexCharts(document.getElementById('chart-district'), districtChartOptions);
    state.charts.district.render();
}

// Chart 5: Confidence Breakdown
function updateConfidenceChart() {
    let high = 0, nominal = 0, low = 0;

    state.filteredData.forEach(d => {
        if (d[6] === 'h') high++;
        else if (d[6] === 'n') nominal++;
        else low++;
    });

    state.charts.confidence.updateSeries([high, nominal, low]);
}

// =========================================
// Data Table
// =========================================
function renderTable() {
    const tbody = document.getElementById('table-body');
    tbody.innerHTML = '';

    // Apply search filter
    let tableData = state.filteredData;
    if (state.searchQuery) {
        tableData = tableData.filter(d => {
            return d[8].toLowerCase().includes(state.searchQuery) ||
                   d[9].toLowerCase().includes(state.searchQuery);
        });
    }

    // Sort
    const col = state.sorting.column;
    const dir = state.sorting.direction === 'asc' ? 1 : -1;

    tableData = [...tableData].sort((a, b) => {
        let va, vb;
        switch (col) {
            case 'date': va = a[2]; vb = b[2]; break;
            case 'prov': va = a[8]; vb = b[8]; break;
            case 'dist': va = a[9]; vb = b[9]; break;
            case 'frp': va = a[5]; vb = b[5]; break;
            case 'bright': va = a[3]; vb = b[3]; break;
            case 't31': va = a[4]; vb = b[4]; break;
            default: va = a[2]; vb = b[2]; break;
        }

        if (typeof va === 'string') {
            return dir * va.localeCompare(vb);
        }
        return dir * (va - vb);
    });

    // Pagination
    const total = tableData.length;
    const totalPages = Math.ceil(total / state.pagination.pageSize) || 1;

    if (state.pagination.currentPage > totalPages) {
        state.pagination.currentPage = totalPages;
    }

    const start = (state.pagination.currentPage - 1) * state.pagination.pageSize;
    const end = Math.min(start + state.pagination.pageSize, total);

    // Update pagination info
    document.getElementById('pag-start').textContent = total > 0 ? start + 1 : 0;
    document.getElementById('pag-end').textContent = end;
    document.getElementById('pag-total').textContent = total.toLocaleString();

    // Update subtitle
    document.getElementById('table-subtitle').textContent =
        `Showing ${total.toLocaleString()} filtered records`;

    // Render rows
    if (total === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 30px;">No records match the current filter selection.</td></tr>';
    } else {
        for (let i = start; i < end; i++) {
            const d = tableData[i];
            const confText = d[6] === 'h' ? 'High' : (d[6] === 'n' ? 'Nominal' : 'Low');
            const badgeClass = d[6] === 'h' ? 'badge-high' : (d[6] === 'n' ? 'badge-nominal' : 'badge-low');

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${d[2]}</td>
                <td><strong>${d[8]}</strong></td>
                <td>${d[9]}</td>
                <td>${d[5].toFixed(2)} MW</td>
                <td>${d[3].toFixed(1)} K</td>
                <td>${d[4].toFixed(1)} K</td>
                <td><span class="badge ${badgeClass}">${confText}</span></td>
            `;
            tbody.appendChild(tr);
        }
    }

    // Render pagination controls
    renderPagination(totalPages);
}

function renderPagination(totalPages) {
    const container = document.getElementById('pagination-controls');
    container.innerHTML = '';

    const currentPage = state.pagination.currentPage;

    // Previous button
    const prevBtn = document.createElement('span');
    prevBtn.className = `pag-btn${currentPage === 1 ? ' disabled' : ''}`;
    prevBtn.innerHTML = '<i class="fa-solid fa-chevron-left"></i>';
    if (currentPage > 1) {
        prevBtn.addEventListener('click', () => {
            state.pagination.currentPage--;
            renderTable();
        });
    }
    container.appendChild(prevBtn);

    // Page numbers (show max 7 pages with ellipsis)
    const pages = [];
    if (totalPages <= 7) {
        for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
        pages.push(1);
        if (currentPage > 3) pages.push('...');

        const start = Math.max(2, currentPage - 1);
        const end = Math.min(totalPages - 1, currentPage + 1);
        for (let i = start; i <= end; i++) pages.push(i);

        if (currentPage < totalPages - 2) pages.push('...');
        pages.push(totalPages);
    }

    pages.forEach(p => {
        const btn = document.createElement('span');
        if (p === '...') {
            btn.className = 'pag-btn disabled';
            btn.textContent = '...';
        } else {
            btn.className = `pag-btn${p === currentPage ? ' active' : ''}`;
            btn.textContent = p;
            if (p !== currentPage) {
                btn.addEventListener('click', () => {
                    state.pagination.currentPage = p;
                    renderTable();
                });
            }
        }
        container.appendChild(btn);
    });

    // Next button
    const nextBtn = document.createElement('span');
    nextBtn.className = `pag-btn${currentPage === totalPages ? ' disabled' : ''}`;
    nextBtn.innerHTML = '<i class="fa-solid fa-chevron-right"></i>';
    if (currentPage < totalPages) {
        nextBtn.addEventListener('click', () => {
            state.pagination.currentPage++;
            renderTable();
        });
    }
    container.appendChild(nextBtn);
}

// =========================================
// CSV Export
// =========================================
function exportCSV() {
    if (state.filteredData.length === 0) {
        alert('No data available to export.');
        return;
    }

    const keys = window.FIRE_DATA_KEYS;
    let csvContent = 'data:text/csv;charset=utf-8,';
    csvContent += keys.join(',') + '\n';

    state.filteredData.forEach(row => {
        csvContent += row.map(val => {
            if (typeof val === 'string' && val.includes(',')) {
                return `"${val}"`;
            }
            return val;
        }).join(',') + '\n';
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);

    const timestamp = new Date().toISOString().substring(0, 10);
    link.setAttribute('download', `pakistan_fire_alerts_filtered_${timestamp}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}
