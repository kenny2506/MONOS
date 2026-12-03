const crypto = require('crypto');
const { appData, saveDB, getStoreData } = require('../config/db');

const TN_CITY_MAP = (() => {
    const base = [
        'Bogotá D.C. - Bogotá', 'Antioquia - Medellín', 'Valle del Cauca - Cali', 'Atlántico - Barranquilla',
        'Santander - Bucaramanga', 'Bolívar - Cartagena', 'Risaralda - Pereira', 'Quindío - Armenia',
        'Caldas - Manizales', 'Norte de Santander - Cúcuta', 'Tolima - Ibagué', 'Meta - Villavicencio',
        'Huila - Neiva', 'Cesar - Valledupar', 'Magdalena - Santa Marta', 'Nariño - Pasto',
        'Boyacá - Tunja', 'Córdoba - Montería', 'Cauca - Popayán', 'Sucre - Sincelejo',
        'Cundinamarca - Chía', 'Cundinamarca - Soacha', 'Cundinamarca - Zipaquirá',
        'Antioquia - Rionegro', 'Antioquia - Envigado', 'Antioquia - Bello',
        'Valle del Cauca - Palmira', 'Valle del Cauca - Tuluá', 'Boyacá - Duitama',
        'Boyacá - Sogamoso', 'Casanare - Yopal'
    ];
    const map = {};
    base.forEach(full => {
        map[normStr(full)] = full;
        const parts = full.split(' - ');
        if (parts[1]) map[normStr(parts[1])] = full;
    });
    map['bogota dc'] = 'Bogotá D.C. - Bogotá';
    map['bogota d.c.'] = 'Bogotá D.C. - Bogotá';
    map['bogota d.c'] = 'Bogotá D.C. - Bogotá';
    map['cundinamarca - bogota'] = 'Bogotá D.C. - Bogotá';
    return map;
})();

const TN_PAIS_MAP = {
    'co': 'Colombia', 'col': 'Colombia', 'colombia': 'Colombia',
    'us': 'Estados Unidos', 'usa': 'Estados Unidos', 'eeuu': 'Estados Unidos', 'united states': 'Estados Unidos', 'estados unidos': 'Estados Unidos',
    'es': 'España', 'espana': 'España', 'spain': 'España',
    'mx': 'México', 'mexico': 'México',
    'cl': 'Chile', 'chile': 'Chile',
    'ec': 'Ecuador', 'ecuador': 'Ecuador',
    'pe': 'Perú', 'peru': 'Perú'
};

function homologarPaisTN(raw) {
    const clean = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!clean) return 'Colombia';
    const key = normStr(clean);
    if (TN_PAIS_MAP[key]) return TN_PAIS_MAP[key];
    return clean.replace(/\S+/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

function homologarCiudadTN(raw) {
    const clean = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!clean) return 'Bogotá D.C. - Bogotá';
    const key = normStr(clean);
    if (TN_CITY_MAP[key]) return TN_CITY_MAP[key];
    for (const part of clean.split(/\s*[-,]\s*/)) {
        const pKey = normStr(part);
        if (TN_CITY_MAP[pKey]) return TN_CITY_MAP[pKey];
    }
    return clean.replace(/\S+/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

/**
 * Normaliza teléfonos colombianos (+57 3XX XXX XXXX -> 3XX XXX XXXX)
 */
function normalizePhone(rawPhone) {
    if (!rawPhone) return '';
    let cleaned = String(rawPhone).replace(/[^\d+]/g, '');
    if (cleaned.startsWith('+57')) cleaned = cleaned.slice(3);
    else if (cleaned.startsWith('57') && cleaned.length > 10) cleaned = cleaned.slice(2);
    
    // Si tiene 10 dígitos (ej. 3123456789), formatear como 312 345 6789 para mantener consistencia con la UI
    if (cleaned.length === 10) {
        return `${cleaned.slice(0, 3)} ${cleaned.slice(3, 6)} ${cleaned.slice(6)}`;
    }
    return cleaned;
}

/**
 * Consulta los detalles completos de una orden en la API REST de Tiendanube
 */
async function fetchOrderFromTiendanube(storeId, orderId, accessToken) {
    const url = `https://api.tiendanube.com/v1/${storeId}/orders/${orderId}`;
    console.log(`[Tiendanube Service] Consultando orden ${orderId} en API Tiendanube...`);

    const res = await fetch(url, {
        method: 'GET',
        headers: {
            'Authentication': `bearer ${accessToken}`,
            'User-Agent': 'Monos Multitienda (soporte@monos.com)',
            'Content-Type': 'application/json'
        }
    });

    if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Error ${res.status} al consultar API Tiendanube: ${errText}`);
    }

    return await res.json();
}

/**
 * Convierte un objeto de orden de Tiendanube en uno o varios registros de ventas para Monos
 */
function parseTiendanubeOrderToVentas(order, targetStore = 'monos') {
    if (!order) return [];

    const orderId = order.id;
    const orderNumber = order.number || order.id;
    const createdAt = order.created_at || order.paid_at || new Date().toISOString();
    const fecha = createdAt.split('T')[0];

    // 1. Datos del Cliente
    const customer = order.customer || {};
    const shipping = order.shipping_address || customer.default_address || order.billing_address || {};
    
    let cliente = (customer.name || '').trim();
    if (!cliente && (shipping.first_name || shipping.last_name)) {
        cliente = `${shipping.first_name || ''} ${shipping.last_name || ''}`.trim();
    }
    if (!cliente) cliente = 'Cliente Tiendanube';

    const cedula = String(
        customer.identification || 
        customer.document || 
        shipping.identification || 
        (order.billing_address && order.billing_address.identification) || 
        ''
    ).trim();

    const rawPhone = customer.phone || shipping.phone || (customer.default_address && customer.default_address.phone) || '';
    const telefono = normalizePhone(rawPhone);

    const email = (customer.email || order.contact_email || '').trim().toLowerCase();

    // 2. Datos de Envío y Dirección
    const addrParts = [];
    const baseAddr = (shipping.address || shipping.address1 || '').trim();
    if (baseAddr) addrParts.push(baseAddr);
    
    if (shipping.number && !baseAddr.includes(shipping.number)) {
        addrParts.push(`# ${shipping.number}`);
    }
    
    if (shipping.floor) {
        const floorStr = String(shipping.floor).trim();
        if (/^(piso|apto|interior|torre|oficina)/i.test(floorStr)) {
            addrParts.push(floorStr);
        } else {
            addrParts.push(`Apto/Piso ${floorStr}`);
        }
    }
    
    if (shipping.locality && !baseAddr.toLowerCase().includes(shipping.locality.toLowerCase())) {
        addrParts.push(`(${shipping.locality})`);
    }
    
    const direccion = addrParts.join(' ').trim() || (shipping.name ? `Entrega a ${shipping.name}` : 'Dirección en Tiendanube');
    
    let ciudad = (shipping.city || '').trim();
    const province = (shipping.province || '').trim();
    if (province && ciudad && !ciudad.toLowerCase().includes(province.toLowerCase())) {
        ciudad = `${province} - ${ciudad}`;
    } else if (!ciudad && province) {
        ciudad = province;
    }
    ciudad = ciudad ? homologarCiudadTN(ciudad) : 'Colombia';

    const pais = homologarPaisTN(shipping.country || 'Colombia');

    const shippingCustomerVal = parseFloat(order.shipping_cost_customer) || 
                                parseFloat(order.shipping_cost) || 0;
    const shippingOwnerVal = parseFloat(order.shipping_cost_owner) || 0;
    const shippingOptionName = order.shipping_option || order.shipping_option_reference || 'Envío Tiendanube';

    // 3. Método de pago y Notas
    const paymentGateway = order.gateway || order.payment_method || 'Tiendanube';
    const generalNote = (order.note || order.owner_note || '').trim();

    // 4. Mapeo de Productos / Prendas
    const products = Array.isArray(order.products) && order.products.length > 0 
        ? order.products 
        : [{
            name: 'Producto Tiendanube',
            price: order.total || 0,
            quantity: 1,
            variant_values: []
        }];

    const ventas = [];
    const totalProducts = products.length;

    products.forEach((prod, index) => {
        // Generar ID único y predecible
        const ventaId = totalProducts === 1 ? `TN-${orderNumber}` : `TN-${orderNumber}-${index + 1}`;

        // Determinar Talla o Variante
        let talla = 'Única';
        if (Array.isArray(prod.variant_values) && prod.variant_values.length > 0) {
            talla = prod.variant_values.join(' / ');
        } else if (prod.variant_name) {
            talla = prod.variant_name;
        } else if (prod.size) {
            talla = prod.size;
        }

        // Determinar Foto del producto
        let foto = 'https://via.placeholder.com/50';
        if (prod.image && prod.image.src) {
            foto = prod.image.src;
        } else if (typeof prod.image === 'string' && prod.image.startsWith('http')) {
            foto = prod.image;
        } else if (prod.image_url) {
            foto = prod.image_url;
        }

        // Notas del ítem
        const itemNotes = [];
        if (generalNote) itemNotes.push(generalNote);
        if (prod.sku) itemNotes.push(`SKU: ${prod.sku}`);
        if (totalProducts > 1) itemNotes.push(`Ítem ${index + 1} de ${totalProducts} (Orden #${orderNumber})`);

        const venta = {
            id: ventaId,
            fecha: fecha,
            producto: (prod.name || 'Producto').trim(),
            talla: talla,
            pais: pais,
            ciudad: ciudad,
            plataforma: 'Página Web',
            cliente: cliente,
            cedula: cedula,
            telefono: telefono,
            email: email,
            direccion: direccion,
            envio: 'Pago',
            guia: order.shipping_tracking_number || '',
            costo: parseFloat(prod.cost) || 0,
            valor: parseFloat(prod.price) || 0,
            foto: foto,
            estado: 'pendiente',
            observacion: itemNotes.join(' | '),
            extra_data: {
                tiendanube_order_id: orderId,
                tiendanube_order_number: orderNumber,
                tiendanube_store_id: order.store_id || null,
                payment_status: order.payment_status || 'paid',
                metodoPago: paymentGateway,
                descuento: parseFloat(order.discount) || 0,
                shippingValue: shippingCustomerVal,
                shippingRealCost: shippingOwnerVal,
                shippingOption: shippingOptionName,
                qty: parseInt(prod.quantity, 10) || 1,
                canal: 'Tiendanube'
            }
        };

        ventas.push(venta);
    });

    return ventas;
}

/**
 * Valida la firma HMAC de Tiendanube si se ha configurado un Client Secret
 */
function verifyTiendanubeHmac(rawBody, signature, secret) {
    if (!secret || !signature) return true; // Si no hay secret configurado, pasar
    try {
        const computed = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
        return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(signature));
    } catch (e) {
        console.error('[Tiendanube Service] Error validando firma HMAC:', e.message);
        return false;
    }
}

function normStr(str) {
    return String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

/**
 * Procesa y guarda la orden en la base de datos de Monos y en memoria
 */
async function processAndSaveOrder(order, targetStore = 'monos', options = {}) {
    const store = targetStore.toLowerCase();
    const storeData = getStoreData(store);
    const ventas = parseTiendanubeOrderToVentas(order, store);
    const skipExisting = Boolean(options.skipExisting);

    console.log(`[Tiendanube Service] Procesando ${ventas.length} ítems de la orden #${order.number || order.id} para la tienda "${store}"...`);

    const savedRecords = [];

    for (const venta of ventas) {
        const tnOrderId = venta.extra_data && venta.extra_data.tiendanube_order_id;
        const existingIdx = storeData.ventas.findIndex(v =>
            String(v.id) === String(venta.id) ||
            (tnOrderId && v.extra_data && String(v.extra_data.tiendanube_order_id) === String(tnOrderId) && normStr(v.producto) === normStr(venta.producto))
        );

        if (skipExisting) {
            if (existingIdx >= 0) continue;
            const vTel = String(venta.telefono || '').replace(/\D/g, '');
            const vCli = normStr(venta.cliente);
            const vProd = normStr(venta.producto);
            const duplicateManual = storeData.ventas.some(v => {
                if (v.fecha !== venta.fecha) return false;
                const sameTel = vTel && String(v.telefono || '').replace(/\D/g, '') === vTel;
                const sameCli = vCli && normStr(v.cliente) === vCli;
                if (!sameTel && !sameCli) return false;
                return normStr(v.producto) === vProd || (Number(v.valor) || 0) === (Number(venta.valor) || 0);
            });
            if (duplicateManual) continue;
        }

        if (existingIdx >= 0) {
            const prev = storeData.ventas[existingIdx];
            const preservedEstado = (prev.estado && prev.estado !== 'Sin enviar') ? prev.estado : venta.estado;
            const merged = {
                ...venta,
                estado: preservedEstado,
                guia: prev.guia || venta.guia,
                transportadora: prev.transportadora || venta.transportadora,
                costo: (Number(prev.costo) > 0) ? prev.costo : venta.costo,
                emailLogs: prev.emailLogs || venta.emailLogs
            };
            storeData.ventas[existingIdx] = merged;
            saveDB(store, 'venta', merged);
            savedRecords.push(merged);
            console.log(`[Tiendanube Service] Actualizada venta existente preservando estado (${preservedEstado}): ${venta.id}`);
        } else {
            storeData.ventas.unshift(venta);
            saveDB(store, 'venta', venta);
            savedRecords.push(venta);
            console.log(`[Tiendanube Service] Registrada nueva venta: ${venta.id} (${venta.producto})`);
        }
    }

    return savedRecords;
}

module.exports = {
    normalizePhone,
    fetchOrderFromTiendanube,
    parseTiendanubeOrderToVentas,
    verifyTiendanubeHmac,
    processAndSaveOrder
};
