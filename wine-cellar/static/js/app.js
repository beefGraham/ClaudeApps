'use strict';

// ===== State =====
const state = {
    wines: [],
    filters: { color: '', search: '', sort: 'created_at' },
    currentWineId: null,
    cameraStream: null,
    capturedImageData: null,
};

// ===== DOM References =====
const $ = (id) => document.getElementById(id);
const $q = (sel) => document.querySelector(sel);

const els = {
    wineGrid: $('wineGrid'),
    searchInput: $('searchInput'),
    sortSelect: $('sortSelect'),
    modalWine: $('modalWine'),
    modalDetail: $('modalDetail'),
    modalTitle: $('modalTitle'),
    wineForm: $('wineForm'),
    photoPreview: $('photoPreview'),
    photoPlaceholder: $('photoPlaceholder'),
    capturedImage: $('capturedImage'),
    cameraSection: $('cameraSection'),
    cameraStream: $('cameraStream'),
    btnAddWine: $('btnAddWine'),
    btnCamera: $('btnCamera'),
    btnUpload: $('btnUpload'),
    btnAnalyze: $('btnAnalyze'),
    btnCapture: $('btnCapture'),
    btnCancelCamera: $('btnCancelCamera'),
    btnCloseModal: $('btnCloseModal'),
    btnCancelForm: $('btnCancelForm'),
    btnCloseDetail: $('btnCloseDetail'),
    btnEditDetail: $('btnEditDetail'),
    btnDeleteDetail: $('btnDeleteDetail'),
    fileInput: $('fileInput'),
    analyzeStatus: $('analyzeStatus'),
    detailContent: $('detailContent'),
    detailTitle: $('detailTitle'),
    toast: $('toast'),
    statTotalWines: $('statTotalWines'),
    statTotalBottles: $('statTotalBottles'),
    statAvgRating: $('statAvgRating'),
    colorChart: $('colorChart'),
    countryChart: $('countryChart'),
};

// ===== API =====
const api = {
    async get(url) {
        const res = await fetch(url);
        if (!res.ok) throw new Error((await res.json()).error || 'Erreur serveur');
        return res.json();
    },
    async post(url, data) {
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        if (!res.ok) throw new Error((await res.json()).error || 'Erreur serveur');
        return res.json();
    },
    async put(url, data) {
        const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        if (!res.ok) throw new Error((await res.json()).error || 'Erreur serveur');
        return res.json();
    },
    async del(url) {
        const res = await fetch(url, { method: 'DELETE' });
        if (!res.ok) throw new Error((await res.json()).error || 'Erreur serveur');
        return res.json();
    },
};

// ===== Toast =====
let toastTimer;
function showToast(msg, type = 'success') {
    clearTimeout(toastTimer);
    els.toast.textContent = msg;
    els.toast.className = `toast show ${type}`;
    toastTimer = setTimeout(() => els.toast.className = 'toast', 3000);
}

// ===== Wine Grid =====
async function loadWines() {
    const params = new URLSearchParams();
    if (state.filters.color) params.set('color', state.filters.color);
    if (state.filters.search) params.set('search', state.filters.search);
    if (state.filters.sort) params.set('sort', state.filters.sort);

    try {
        state.wines = await api.get(`/api/wines?${params}`);
        renderWines();
    } catch (e) {
        showToast(e.message, 'error');
    }
}

function renderWines() {
    if (!state.wines.length) {
        els.wineGrid.innerHTML = `
            <div class="empty-state">
                <div class="empty-icon">🍷</div>
                <h3>Cave vide</h3>
                <p>Commencez par ajouter votre premier vin ou modifiez les filtres.</p>
            </div>`;
        return;
    }

    els.wineGrid.innerHTML = state.wines.map(wine => {
        const colorLabel = { rouge: '🔴', blanc: '⚪', rosé: '🌸', pétillant: '✨', autre: '⚫' };
        const stars = wine.rating ? '★'.repeat(wine.rating) + '☆'.repeat(5 - wine.rating) : '';
        const imgHtml = wine.image_data
            ? `<img src="${escapeAttr(wine.image_data)}" alt="${escapeAttr(wine.name)}" loading="lazy">`
            : `<div class="wine-card-placeholder">🍷</div>`;

        return `
            <div class="wine-card" data-id="${wine.id}" role="button" tabindex="0" aria-label="${escapeAttr(wine.name)}">
                <div class="wine-card-image">
                    ${imgHtml}
                    ${wine.color ? `<div class="wine-color-dot ${escapeAttr(wine.color)}">${colorLabel[wine.color] || ''}</div>` : ''}
                </div>
                <div class="wine-card-body">
                    <div class="wine-card-name">${escapeHtml(wine.name)}</div>
                    ${wine.appellation ? `<div class="wine-card-appellation">${escapeHtml(wine.appellation)}</div>` : ''}
                    <div class="wine-card-meta">
                        <span class="wine-card-vintage">${wine.vintage || '—'}</span>
                        <span class="wine-card-qty">${wine.quantity || 1} btl</span>
                        ${stars ? `<span class="wine-card-rating">${stars}</span>` : ''}
                    </div>
                </div>
            </div>`;
    }).join('');

    els.wineGrid.querySelectorAll('.wine-card').forEach(card => {
        card.addEventListener('click', () => openDetail(parseInt(card.dataset.id)));
        card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') openDetail(parseInt(card.dataset.id)); });
    });
}

// ===== Detail Modal =====
function openDetail(id) {
    const wine = state.wines.find(w => w.id === id);
    if (!wine) return;

    state.currentWineId = id;
    els.detailTitle.textContent = wine.name;

    const stars = wine.rating ? '<span class="detail-rating">' + '★'.repeat(wine.rating) + '☆'.repeat(5 - wine.rating) + '</span>' : '';

    els.detailContent.innerHTML = `
        ${wine.image_data ? `<img src="${escapeAttr(wine.image_data)}" class="detail-image" alt="${escapeAttr(wine.name)}">` : ''}
        <div class="detail-header">
            <div class="detail-name">${escapeHtml(wine.name)}</div>
            ${wine.appellation ? `<div class="detail-appellation">${escapeHtml(wine.appellation)}</div>` : ''}
            <div class="detail-badges">
                ${wine.color ? `<span class="badge ${escapeAttr(wine.color)}">${escapeHtml(wine.color)}</span>` : ''}
                ${wine.vintage ? `<span class="badge vintage">${wine.vintage}</span>` : ''}
                ${stars}
            </div>
        </div>
        <div class="detail-grid">
            ${wine.vigneron ? detailField('Vigneron', wine.vigneron) : ''}
            ${wine.region ? detailField('Région', wine.region) : ''}
            ${wine.country ? detailField('Pays', wine.country) : ''}
            ${wine.grape_variety ? detailField('Cépage', wine.grape_variety) : ''}
            ${wine.quantity != null ? detailField('Quantité', `${wine.quantity} bouteille${wine.quantity > 1 ? 's' : ''}`) : ''}
            ${wine.price ? detailField('Prix', `${parseFloat(wine.price).toFixed(2)} €`) : ''}
        </div>
        ${wine.notes ? `<div class="detail-notes">${escapeHtml(wine.notes)}</div>` : ''}
    `;

    openModal(els.modalDetail);
}

function detailField(label, value) {
    return `<div class="detail-field"><label>${label}</label><span>${escapeHtml(String(value))}</span></div>`;
}

// ===== Add/Edit Modal =====
function openAddModal() {
    resetForm();
    els.modalTitle.textContent = 'Ajouter un vin';
    $('wineId').value = '';
    openModal(els.modalWine);
}

async function openEditModal(id) {
    closeModal(els.modalDetail);
    try {
        const wine = await api.get(`/api/wines/${id}`);
        resetForm();
        els.modalTitle.textContent = 'Modifier le vin';
        $('wineId').value = wine.id;
        $('wineName').value = wine.name || '';
        $('wineColor').value = wine.color || '';
        $('wineVintage').value = wine.vintage || '';
        $('wineAppellation').value = wine.appellation || '';
        $('wineVigneron').value = wine.vigneron || '';
        $('wineRegion').value = wine.region || '';
        $('wineCountry').value = wine.country || '';
        $('wineGrape').value = wine.grape_variety || '';
        $('wineQuantity').value = wine.quantity ?? 1;
        $('winePrice').value = wine.price || '';
        $('wineNotes').value = wine.notes || '';
        $('wineRating').value = wine.rating || '';
        setRatingStars(wine.rating);

        if (wine.image_data) {
            state.capturedImageData = wine.image_data;
            els.capturedImage.src = wine.image_data;
            els.capturedImage.style.display = 'block';
            els.photoPlaceholder.style.display = 'none';
            els.photoPreview.classList.add('has-image');
            els.btnAnalyze.style.display = 'flex';
        }

        openModal(els.modalWine);
    } catch (e) {
        showToast(e.message, 'error');
    }
}

function resetForm() {
    els.wineForm.reset();
    $('wineId').value = '';
    state.capturedImageData = null;
    els.capturedImage.src = '';
    els.capturedImage.style.display = 'none';
    els.photoPlaceholder.style.display = 'flex';
    els.photoPreview.classList.remove('has-image');
    els.btnAnalyze.style.display = 'none';
    els.cameraSection.style.display = 'none';
    els.analyzeStatus.style.display = 'none';
    setRatingStars(0);
    stopCamera();
}

// ===== Form Submit =====
els.wineForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('wineId').value;
    const data = {
        name: $('wineName').value.trim(),
        color: $('wineColor').value,
        vintage: $('wineVintage').value ? parseInt($('wineVintage').value) : null,
        appellation: $('wineAppellation').value.trim(),
        vigneron: $('wineVigneron').value.trim(),
        region: $('wineRegion').value.trim(),
        country: $('wineCountry').value.trim(),
        grape_variety: $('wineGrape').value.trim(),
        quantity: parseInt($('wineQuantity').value) || 1,
        price: $('winePrice').value ? parseFloat($('winePrice').value) : null,
        notes: $('wineNotes').value.trim(),
        rating: $('wineRating').value ? parseInt($('wineRating').value) : null,
        image_data: state.capturedImageData || null,
    };

    const submitBtn = els.wineForm.querySelector('[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Enregistrement...';

    try {
        if (id) {
            await api.put(`/api/wines/${id}`, data);
            showToast('Vin modifié avec succès', 'success');
        } else {
            await api.post('/api/wines', data);
            showToast('Vin ajouté à la cave', 'success');
        }
        closeModal(els.modalWine);
        await loadWines();
    } catch (e) {
        showToast(e.message, 'error');
    } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>Enregistrer';
    }
});

// ===== Delete =====
els.btnDeleteDetail.addEventListener('click', async () => {
    if (!state.currentWineId) return;
    const wine = state.wines.find(w => w.id === state.currentWineId);
    if (!confirm(`Supprimer "${wine?.name}" de la cave ?`)) return;

    try {
        await api.del(`/api/wines/${state.currentWineId}`);
        showToast('Vin supprimé', 'success');
        closeModal(els.modalDetail);
        await loadWines();
    } catch (e) {
        showToast(e.message, 'error');
    }
});

// ===== Camera =====
els.btnCamera.addEventListener('click', async () => {
    try {
        state.cameraStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
        });
        els.cameraStream.srcObject = state.cameraStream;
        els.cameraSection.style.display = 'block';
        els.cameraSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (e) {
        showToast('Impossible d\'accéder à la caméra. Vérifiez les permissions.', 'error');
    }
});

els.btnCapture.addEventListener('click', () => {
    const video = els.cameraStream;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    const imageData = canvas.toDataURL('image/jpeg', 0.85);

    setPreviewImage(imageData);
    stopCamera();
    els.cameraSection.style.display = 'none';
});

els.btnCancelCamera.addEventListener('click', () => {
    stopCamera();
    els.cameraSection.style.display = 'none';
});

function stopCamera() {
    if (state.cameraStream) {
        state.cameraStream.getTracks().forEach(t => t.stop());
        state.cameraStream = null;
    }
    els.cameraStream.srcObject = null;
}

// ===== File Upload =====
els.btnUpload.addEventListener('click', () => els.fileInput.click());

els.fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { showToast('Image trop lourde (max 10 Mo)', 'error'); return; }

    const reader = new FileReader();
    reader.onload = (ev) => setPreviewImage(ev.target.result);
    reader.readAsDataURL(file);
    e.target.value = '';
});

function setPreviewImage(dataUrl) {
    state.capturedImageData = dataUrl;
    els.capturedImage.src = dataUrl;
    els.capturedImage.style.display = 'block';
    els.photoPlaceholder.style.display = 'none';
    els.photoPreview.classList.add('has-image');
    els.btnAnalyze.style.display = 'flex';
}

// ===== AI Analysis =====
els.btnAnalyze.addEventListener('click', async () => {
    if (!state.capturedImageData) return;

    els.analyzeStatus.style.display = 'flex';
    els.btnAnalyze.disabled = true;

    try {
        const result = await api.post('/api/analyze-image', { image_data: state.capturedImageData });
        fillFormFromAnalysis(result);
        showToast('Analyse terminée ! Vérifiez les informations.', 'info');
    } catch (e) {
        showToast(e.message || 'Impossible d\'analyser l\'image', 'error');
    } finally {
        els.analyzeStatus.style.display = 'none';
        els.btnAnalyze.disabled = false;
    }
});

function fillFormFromAnalysis(data) {
    if (data.name && !$('wineName').value) $('wineName').value = data.name;
    if (data.appellation) $('wineAppellation').value = data.appellation;
    if (data.color) $('wineColor').value = data.color;
    if (data.vintage) $('wineVintage').value = data.vintage;
    if (data.vigneron) $('wineVigneron').value = data.vigneron;
    if (data.region) $('wineRegion').value = data.region;
    if (data.country) $('wineCountry').value = data.country;
    if (data.grape_variety) $('wineGrape').value = data.grape_variety;
}

// ===== Rating Stars =====
function setRatingStars(value) {
    document.querySelectorAll('.star').forEach(star => {
        star.classList.toggle('active', parseInt(star.dataset.value) <= value);
    });
    $('wineRating').value = value || '';
}

document.querySelectorAll('.star').forEach(star => {
    star.addEventListener('click', () => {
        const val = parseInt(star.dataset.value);
        const current = parseInt($('wineRating').value) || 0;
        setRatingStars(val === current ? 0 : val);
    });
    star.addEventListener('mouseenter', () => {
        const val = parseInt(star.dataset.value);
        document.querySelectorAll('.star').forEach(s => s.classList.toggle('active', parseInt(s.dataset.value) <= val));
    });
    star.addEventListener('mouseleave', () => {
        const current = parseInt($('wineRating').value) || 0;
        setRatingStars(current);
    });
});

// ===== Navigation =====
document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
        document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const view = btn.dataset.view;
        document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
        $(`view${view.charAt(0).toUpperCase() + view.slice(1)}`).classList.add('active');

        if (view === 'stats') await loadStats();
    });
});

// ===== Filters =====
let searchTimer;
els.searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        state.filters.search = els.searchInput.value;
        loadWines();
    }, 300);
});

document.querySelectorAll('.pill').forEach(pill => {
    pill.addEventListener('click', () => {
        document.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        state.filters.color = pill.dataset.color;
        loadWines();
    });
});

els.sortSelect.addEventListener('change', () => {
    state.filters.sort = els.sortSelect.value;
    loadWines();
});

// ===== Modals =====
function openModal(modal) {
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
}

function closeModal(modal) {
    modal.classList.remove('open');
    document.body.style.overflow = '';
    if (modal === els.modalWine) {
        stopCamera();
    }
}

els.btnAddWine.addEventListener('click', openAddModal);
els.btnCloseModal.addEventListener('click', () => closeModal(els.modalWine));
els.btnCancelForm.addEventListener('click', () => closeModal(els.modalWine));
els.btnCloseDetail.addEventListener('click', () => closeModal(els.modalDetail));
els.btnEditDetail.addEventListener('click', () => openEditModal(state.currentWineId));

$('modalOverlay').addEventListener('click', () => closeModal(els.modalWine));
$('detailOverlay').addEventListener('click', () => closeModal(els.modalDetail));

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        if (els.modalWine.classList.contains('open')) closeModal(els.modalWine);
        if (els.modalDetail.classList.contains('open')) closeModal(els.modalDetail);
    }
});

// ===== Stats =====
async function loadStats() {
    try {
        const stats = await api.get('/api/stats');
        els.statTotalWines.textContent = stats.total_wines ?? '0';
        els.statTotalBottles.textContent = stats.total_bottles ?? '0';
        els.statAvgRating.textContent = stats.avg_rating ? `${stats.avg_rating}/5` : '—';

        renderColorChart(stats.by_color);
        renderCountryChart(stats.by_country);
    } catch (e) {
        showToast(e.message, 'error');
    }
}

function renderColorChart(data) {
    if (!data.length) { els.colorChart.innerHTML = '<p style="color:var(--text-muted);font-size:14px">Aucune donnée</p>'; return; }
    const max = Math.max(...data.map(d => d.bottles || d.count));
    const labels = { rouge: 'Rouge', blanc: 'Blanc', rosé: 'Rosé', pétillant: 'Pétillant', autre: 'Autre', null: 'Inconnu' };

    els.colorChart.innerHTML = data.map(d => `
        <div class="chart-row">
            <div class="chart-label">${labels[d.color] || d.color || 'Inconnu'}</div>
            <div class="chart-bar-wrap">
                <div class="chart-bar ${d.color || 'autre'}" style="width:${max ? ((d.bottles || d.count) / max * 100) : 0}%"></div>
            </div>
            <div class="chart-count">${d.bottles || d.count}</div>
        </div>
    `).join('');
}

function renderCountryChart(data) {
    if (!data.length) { els.countryChart.innerHTML = '<p style="color:var(--text-muted);font-size:14px">Aucune donnée</p>'; return; }
    const max = Math.max(...data.map(d => d.count));

    els.countryChart.innerHTML = data.map(d => `
        <div class="chart-row">
            <div class="chart-label">${escapeHtml(d.country || 'Inconnu')}</div>
            <div class="chart-bar-wrap">
                <div class="chart-bar country" style="width:${max ? (d.count / max * 100) : 0}%"></div>
            </div>
            <div class="chart-count">${d.count}</div>
        </div>
    `).join('');
}

// ===== Utilities =====
function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}

function escapeAttr(str) {
    if (!str) return '';
    return String(str).replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
}

// ===== Init =====
(async () => {
    await loadWines();
})();
