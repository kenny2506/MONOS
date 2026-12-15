// --- LEALTAD (CON TARJETA DE 10 PUNTOS) ---

function renderLealtad() {
    const searchInput = document.getElementById('clientSearch');
    const q = searchInput ? searchInput.value.toLowerCase().trim() : '';

    const map = {};
    dbVentas.forEach(v => {
        const k = v.cliente.toLowerCase().trim();
        const key = v.cedula ? `${k}_${v.cedula}` : k;
        if (!map[key]) map[key] = { n: v.cliente, t: 0, dates: new Set(), tel: v.telefono, ciu: v.ciudad };
        map[key].t += v.valor;
        if (v.fecha) {
            map[key].dates.add(v.fecha);
        }
    });

    let sorted = Object.values(map).sort((a, b) => b.t - a.t);

    if (q) {
        sorted = sorted.filter(c =>
            (c.n || '').toLowerCase().includes(q) ||
            (c.ciu || '').toLowerCase().includes(q) ||
            (c.tel || '').toLowerCase().includes(q)
        );
    }

    const clientsBanner = document.getElementById('clientsAlertBanner');
    if (clientsBanner && typeof buildLoyaltyBannersHtml === 'function') {
        const html = buildLoyaltyBannersHtml(Object.values(map), false);
        clientsBanner.innerHTML = html;
        clientsBanner.style.display = html ? 'block' : 'none';
    }

    const listContainer = document.getElementById('loyaltyList');
    if (!listContainer) return;

    listContainer.innerHTML = sorted.map((c, i) => {
        const pointsCount = c.dates.size;
        const isFull = pointsCount >= 10;
        const isHalf = pointsCount >= 5 && pointsCount < 10;
        const isNear5 = pointsCount === 4;

        let badgeHtml = '';
        if (isFull) {
            badgeHtml = `<span class="loyalty-badge badge-level-10"><i data-lucide="award" class="lucide-sm"></i> Meta 10 Alcanzada</span>`;
        } else if (isHalf) {
            badgeHtml = `<span class="loyalty-badge badge-level-5"><i data-lucide="shirt" class="lucide-sm"></i> Meta 5: Camiseta Gratis</span>`;
        } else if (isNear5) {
            badgeHtml = `<span class="loyalty-badge" style="background:rgba(99,102,241,0.18); color:#818cf8; border:1px solid rgba(99,102,241,0.4);"><i data-lucide="sparkles" class="lucide-sm"></i> A 1 de Camiseta Gratis</span>`;
        }

        let miniDots = "";
        for (let j = 1; j <= 10; j++) {
            miniDots += `<div class="mini-dot ${j <= pointsCount ? 'filled' : ''}"></div>`;
        }

        const safeName = encodeURIComponent(c.n);

        return `
        <div class="client-card" onclick="openLoyalty(decodeURIComponent('${safeName}'), ${pointsCount})">
            <div class="client-rank">#${i + 1}</div>
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:4px;">
                <strong>${c.n}</strong>
                ${badgeHtml}
            </div>
            <small onclick="event.stopPropagation()">${formatPhoneWhatsApp(c.tel, c.n)}</small>
            <div class="client-stat" style="margin-top:10px;"><span>Ciudad:</span><strong>${c.ciu}</strong></div>
            <div class="client-stat"><span>Pedidos:</span><strong class="${isFull ? 'full-loyalty-blink' : ''}">${pointsCount}</strong></div>
            <div class="client-stat"><span>Invertido:</span><strong>$${c.t.toLocaleString()}</strong></div>
            <div class="mini-progress-loyalty">
                ${miniDots}
            </div>
        </div>
    `}).join('');

    if (window.lucide) window.lucide.createIcons();
}

function closeLoyalty(e) {
    if (!e || e.target === document.getElementById('loyaltyOverlay') || !document.getElementById('walletCard').contains(e.target) && !e.target.closest('.btn-download-wallet')) {
        document.getElementById('loyaltyOverlay').style.display = "none";
    }
}

let _currentLoyaltyClient = { name: '', count: 0, telefono: '' };
const _loyaltyImgCache = {};

function loadLoyaltyImg(src) {
    if (_loyaltyImgCache[src] && _loyaltyImgCache[src].complete) return Promise.resolve(_loyaltyImgCache[src]);
    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => { _loyaltyImgCache[src] = img; resolve(img); };
        img.onerror = () => resolve(null);
        img.src = encodeURI(src);
    });
}

function openLoyalty(name, count) {
    ['/wallet_card.jpg', '/bana.png', '/Capa 3.png', '/nnnb.png'].forEach(loadLoyaltyImg);
    const cliNorm = String(name || '').toLowerCase().trim();
    const matchSale = Array.isArray(dbVentas) ? dbVentas.find(v => (v.cliente || '').toLowerCase().trim() === cliNorm && v.telefono) : null;
    _currentLoyaltyClient = { name, count, telefono: matchSale ? matchSale.telefono : '' };
    const isV = sessionInfo.store === 'vinilos' || sessionInfo.store === 'redkat';
    const overlay = document.getElementById('loyaltyOverlay');
    const card = document.getElementById('walletCard');

    const alertBox = document.getElementById('loyaltyAlert');
    if (alertBox) alertBox.classList.remove('full-loyalty-blink');

    overlay.style.display = "flex";
    overlay.style.opacity = "1";
    overlay.style.pointerEvents = "auto";

    document.getElementById('loyaltyClientName').innerText = name.toUpperCase();

    const grid = document.getElementById('loyaltyGrid');
    grid.innerHTML = "";
    for (let i = 1; i <= 10; i++) {
        const point = document.createElement('div');
        const isFilled = i <= count;
        point.className = `wallet-dot-stamp ${isFilled ? 'filled' : 'empty'}`;
        if (isFilled) {
            let stampImg = '/bana.png';
            let extraStyle = '';
            if (i === 5) {
                stampImg = '/Capa 3.png';
            } else if (i === 10) {
                stampImg = '/nnnb.png';
            } else {
                extraStyle = 'transform: translate(0px, 0px);';
            }

            point.innerHTML = `<img src="${encodeURI(stampImg)}" style="width:36px; height:36px; object-fit:contain; filter:drop-shadow(0 2px 3px rgba(0,0,0,0.3)); ${extraStyle}">`;
        }
        grid.appendChild(point);
    }

    if (count >= 10) {
        alertBox.innerHTML = "¡META DE 10 ALCANZADA! PREMIO REDIMIBLE ⭐";
        alertBox.classList.add('full-loyalty-blink');
    } else if (count >= 5) {
        alertBox.innerHTML = `<span id="loyaltyCountText">${count}</span> / 10 PUNTOS (¡META 5: CAMISETA GRATIS! 👕)`;
    } else {
        alertBox.innerHTML = `<span id="loyaltyCountText">${count}</span> / 10 PUNTOS ACUMULADOS`;
    }

    card.classList.remove('animated-entry');
    void card.offsetWidth;
    card.className = 'loyalty-card-modal animated-entry';
}

async function generateLoyaltyCardDataUrl() {
    const scale = 2;
    const W = 380 * scale;
    const H = 454 * scale;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const count = _currentLoyaltyClient.count || 0;
    const name = String(_currentLoyaltyClient.name || 'CLIENTE').toUpperCase();
    const [bg, bana, capa3, nnnb] = await Promise.all([
        loadLoyaltyImg('/wallet_card.jpg'),
        loadLoyaltyImg('/bana.png'),
        loadLoyaltyImg('/Capa 3.png'),
        loadLoyaltyImg('/nnnb.png')
    ]);

    // Fondo redondeado de la tarjeta
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, W, H, 24 * scale);
    ctx.clip();
    if (bg) {
        ctx.drawImage(bg, 0, 0, W, H);
    } else {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, W, H);
    }

    // Grilla 5x2 exacta según style.css
    const gridX = 0.036 * W;
    const gridY = 0.287 * H;
    const gridW = 0.926 * W;
    const gridH = 0.238 * H;
    const gapY = 16 * scale;
    const colW = gridW / 5;
    const rowH = (gridH - gapY) / 2;
    const stampSize = 36 * scale;

    for (let i = 1; i <= 10; i++) {
        if (i > count) continue;
        const idx = i - 1;
        const col = idx % 5;
        const row = Math.floor(idx / 5);
        const cx = gridX + col * colW + colW / 2;
        const cy = gridY + row * (rowH + gapY) + rowH / 2;
        const stampImg = i === 5 ? capa3 : (i === 10 ? nnnb : bana);
        if (stampImg) {
            ctx.drawImage(stampImg, cx - stampSize / 2, cy - stampSize / 2, stampSize, stampSize);
        }
    }

    // Footer: Nombre + Alerta de puntos
    const statusTxt = count >= 10
        ? '¡META DE 10 ALCANZADA! PREMIO REDIMIBLE ⭐'
        : (count >= 5 ? `${count} / 10 PUNTOS (¡META 5: CAMISETA GRATIS! 👕)` : `${count} / 10 PUNTOS ACUMULADOS`);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${15 * scale}px "Plus Jakarta Sans", Inter, sans-serif`;
    const nameW = Math.min(W - 40 * scale, ctx.measureText(name).width + 28 * scale);
    const nameH = 28 * scale;
    const statusH = 22 * scale;
    const footerBottom = H - 22 * scale;
    const statusY = footerBottom - statusH / 2;
    const nameY = statusY - statusH / 2 - 6 * scale - nameH / 2;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - nameW / 2, nameY - nameH / 2, nameW, nameH, 10 * scale);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(name, W / 2, nameY);

    ctx.font = `800 ${10 * scale}px "Plus Jakarta Sans", Inter, sans-serif`;
    const stW = Math.min(W - 30 * scale, ctx.measureText(statusTxt).width + 24 * scale);
    ctx.fillStyle = count >= 10 ? 'rgba(245, 158, 11, 0.92)' : 'rgba(0, 0, 0, 0.82)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - stW / 2, statusY - statusH / 2, stW, statusH, 8 * scale);
    ctx.fill();
    ctx.fillStyle = count >= 10 ? '#111827' : '#34d399';
    ctx.fillText(statusTxt, W / 2, statusY);
    ctx.restore();

    return canvas.toDataURL('image/jpeg', 0.92);
}

async function downloadLoyaltyCard() {
    const name = document.getElementById('loyaltyClientName').innerText;
    try {
        const dataUrl = await generateLoyaltyCardDataUrl();
        const link = document.createElement('a');
        link.download = `lealtad_${name.toLowerCase().replace(/\s+/g, '_')}.jpg`;
        link.href = dataUrl;
        link.click();
    } catch (e) {
        console.error("Error generating image:", e);
        alert("Error al procesar la imagen.");
    }
}

function abrirTarjetaPorCliente(nombreCliente) {
    const cliNorm = String(nombreCliente || '').toLowerCase().trim();
    if (!cliNorm) return showToast('Cliente no encontrado');
    const dates = new Set();
    dbVentas.forEach(v => {
        if ((v.cliente || '').toLowerCase().trim() === cliNorm && v.fecha) {
            dates.add(v.fecha);
        }
    });
    openLoyalty(nombreCliente, dates.size);
    if (window.lucide) window.lucide.createIcons();
}

function abrirTarjetaPuntosSeleccionado() {
    const checked = document.querySelector('.proveedor-checkbox:checked');
    if (!checked) return showToast('Selecciona al menos un registro');
    const venta = dbVentas.find(v => String(v.id) === String(checked.value));
    if (!venta || !venta.cliente) return showToast('Cliente no encontrado');
    abrirTarjetaPorCliente(venta.cliente);
}

function abrirTarjetaPuntosModalRastreo() {
    const cli = (_currentRastreo && _currentRastreo.cliente) ? _currentRastreo.cliente : '';
    if (!cli) return showToast('Cliente no disponible');
    if (typeof cerrarModalRastreo === 'function') cerrarModalRastreo();
    abrirTarjetaPorCliente(cli);
}

function getLoyaltySharePayload() {
    const { name, count, telefono } = _currentLoyaltyClient;
    let phoneClean = String(telefono || '').replace(/\D/g, '');
    if (phoneClean.length === 10 && phoneClean.startsWith('3')) {
        phoneClean = '57' + phoneClean;
    }
    const msg = `Muchas gracias por tu compra y por apoyar a MONOS INC.\n¡Aquí te compartimos tu tarjeta de puntos! ✨ Sigue acumulando puntos y disfruta de tus próximas recompensas.\n\nGracias por confiar en nosotros. 🖤`;
    const fileName = `lealtad_${String(name || 'cliente').toLowerCase().replace(/\s+/g, '_')}.jpg`;
    return { name, count, phoneClean, msg, fileName };
}

function copiarTextoLoyalty() {
    const { msg } = getLoyaltySharePayload();
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(msg).then(() => {
            showToast('📋 Texto de tarjeta de puntos copiado para Instagram / TikTok');
        }).catch(() => prompt('Copia el mensaje:', msg));
    } else {
        prompt('Copia el mensaje:', msg);
    }
}

async function compartirTarjetaAppMovil() {
    const { phoneClean, msg, fileName } = getLoyaltySharePayload();
    try {
        const dataUrl = await generateLoyaltyCardDataUrl();
        const blob = await (await fetch(dataUrl)).blob();
        const file = new File([blob], fileName, { type: 'image/jpeg' });

        if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
                files: [file],
                title: 'Tarjeta de Puntos Monos Club',
                text: msg
            });
            return;
        }
        // Fallback en navegadores de escritorio que no soportan compartir archivos
        const link = document.createElement('a');
        link.download = fileName;
        link.href = dataUrl;
        link.click();
        if (phoneClean) {
            window.open(`https://wa.me/${phoneClean}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
        } else {
            showToast('Imagen descargada (compártela en tu WhatsApp).');
        }
    } catch (e) {
        if (e && e.name === 'AbortError') return;
        console.error('Error compartiendo tarjeta:', e);
        showToast('No se pudo abrir el menú de compartir; usa Descargar.');
    }
}

async function enviarTarjetaPuntosWhatsApp() {
    const { name, phoneClean, msg, fileName } = getLoyaltySharePayload();
    if (!phoneClean) {
        showToast('⚠️ El cliente no tiene teléfono registrado.');
        return;
    }

    try {
        showToast('Generando y enviando tarjeta por WhatsApp...');
        const dataUrl = await generateLoyaltyCardDataUrl();

        const res = await fetch('/api/whatsapp/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                phone: phoneClean,
                message: msg,
                media: { base64: dataUrl, mimetype: 'image/jpeg', fileName }
            })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success) {
            showToast(`✅ Tarjeta de puntos enviada por WhatsApp a ${name}`);
            return;
        }
        window.location.href = `https://wa.me/${phoneClean}?text=${encodeURIComponent(msg)}`;
        showToast(`⚠️ WhatsApp interno desconectado (${data.error || 'abre tu sesión en WhatsApp'}). Abriendo enlace directo...`);
    } catch (e) {
        console.error('Error enviando tarjeta por WhatsApp:', e);
        showToast('Error al enviar la tarjeta por WhatsApp');
    }
}
