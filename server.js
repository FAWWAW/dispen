const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const serverless = require('serverless-http');

const app = express();
const PORT = process.env.PORT || 3000;

// ===== Configuration =====
const DISCORD_WEBHOOK_URL = 'https://discord.com/api/webhooks/1471112198368526659/jJwmHAtBOkDjrMoOLTY3QmxJsMFK4NfFTvNc_m8mpGBNo45LfYuQEV8p0Uutbd2VbigJ';

// ===== Middleware =====
app.use(cors());
app.use(express.json());

// Initialize Router
const router = express.Router();

// Mount Router at /api
app.use('/api', router);

// Serve static files (public/ for Vercel compatibility; local dev uses same folder)
app.use(express.static(path.join(__dirname, 'public')));

// Create uploads directory if not exists
// In serverless/production (Vercel) we use /tmp
const isProduction = process.env.NODE_ENV === 'production' || process.env.VERCEL;
const uploadsDir = isProduction ? path.join('/tmp', 'uploads') : path.join(__dirname, 'uploads');

if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

// Multer configuration for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadsDir);
    },
    filename: (req, file, cb) => {
        const timestamp = Date.now();
        const ext = path.extname(file.originalname);
        cb(null, `dispen_${timestamp}${ext}`);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|gif|pdf/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        if (extname && mimetype) {
            cb(null, true);
        } else {
            cb(new Error('Hanya file gambar (JPEG, PNG, GIF) atau PDF yang diizinkan'));
        }
    }
});

// ===== Anti-Spam: Track recent submissions by IP =====
const recentSubmissions = new Map(); // IP -> timestamp

function cleanupOldSubmissions() {
    const now = Date.now();
    for (const [ip, timestamp] of recentSubmissions) {
        if (now - timestamp > 60000) { // Clean up after 60 seconds
            recentSubmissions.delete(ip);
        }
    }
}
setInterval(cleanupOldSubmissions, 30000);

// ===== Database Functions =====
const DB_PATH = isProduction ? path.join('/tmp', 'db.json') : path.join(__dirname, 'db.json');

// Initialize DB in /tmp if not exists (copy from source or create empty)
if (isProduction && !fs.existsSync(DB_PATH)) {
    const defaultDB = { teachers: [], dispensations: [], photoDispensations: [] };
    // Try to copy from local db.json if exists, otherwise default
    if (fs.existsSync(path.join(__dirname, 'db.json'))) {
        try {
            fs.copyFileSync(path.join(__dirname, 'db.json'), DB_PATH);
        } catch (e) {
            fs.writeFileSync(DB_PATH, JSON.stringify(defaultDB));
        }
    } else {
        fs.writeFileSync(DB_PATH, JSON.stringify(defaultDB));
    }
}

function readDB() {
    try {
        const data = fs.readFileSync(DB_PATH, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        return { teachers: [], dispensations: [], photoDispensations: [] };
    }
}

function writeDB(data) {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

function generateTrackingCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = 'DSP-';
    for (let i = 0; i < 6; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
}

function formatDateTime(dateString) {
    const date = new Date(dateString);
    return date.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

// ===== Discord Webhook (Notification Only) =====

async function sendDiscordWebhook(dispensation) {
    const embed = {
        title: '🔔 Permintaan Dispensasi Baru',
        color: 0xf59e0b,
        fields: [
            { name: '👤 Siswa', value: dispensation.studentName, inline: true },
            { name: '🏫 Kelas', value: dispensation.studentClass, inline: true },
            { name: '📋 Alasan', value: dispensation.reason, inline: false },
            { name: '📍 Tujuan', value: dispensation.destination || '-', inline: true },
            { name: '🕐 Waktu Keluar', value: formatDateTime(dispensation.departureTime), inline: true },
            { name: '🕑 Waktu Kembali', value: formatDateTime(dispensation.returnTime), inline: true },
            { name: '🎫 Kode Tracking', value: `\`${dispensation.trackingCode}\``, inline: true },
        ],
        footer: { text: '⏳ Menunggu persetujuan' },
        timestamp: new Date().toISOString()
    };

    const payload = {
        content: null,
        embeds: [embed]
    };

    try {
        const response = await fetch(DISCORD_WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            console.error('Discord webhook error:', response.status, await response.text());
            return false;
        }
        return true;
    } catch (error) {
        console.error('Error sending Discord webhook:', error);
        return false;
    }
}

async function sendDiscordUpdate(dispensation, status, approverName) {
    const color = status === 'approved' ? 0x22c55e : 0xef4444;
    const statusEmoji = status === 'approved' ? '✅' : '❌';
    const statusText = status === 'approved' ? 'DISETUJUI' : 'DITOLAK';

    const embed = {
        title: `${statusEmoji} Dispensasi ${statusText}`,
        color: color,
        fields: [
            { name: '👤 Siswa', value: dispensation.studentName, inline: true },
            { name: '🏫 Kelas', value: dispensation.studentClass, inline: true },
            { name: '📋 Alasan', value: dispensation.reason, inline: false },
            { name: '🎫 Kode Tracking', value: `\`${dispensation.trackingCode}\``, inline: true },
            { name: `${statusEmoji} Diproses oleh`, value: approverName, inline: true },
        ],
        timestamp: new Date().toISOString()
    };

    try {
        await fetch(DISCORD_WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ embeds: [embed] })
        });
    } catch (error) {
        console.error('Error sending Discord update:', error);
    }
}

// ===== API Routes =====

// Get all dispensations
router.get('/dispensations', (req, res) => {
    const db = readDB();
    let dispensations = db.dispensations || [];

    // Filter by tracking code if provided
    if (req.query.trackingCode) {
        dispensations = dispensations.filter(d => d.trackingCode === req.query.trackingCode);
    }

    res.json(dispensations);
});

// Get single dispensation
router.get('/dispensations/:id', (req, res) => {
    const db = readDB();
    const dispensation = db.dispensations.find(d => d.id === parseInt(req.params.id));
    if (dispensation) {
        res.json(dispensation);
    } else {
        res.status(404).json({ error: 'Not found' });
    }
});

// Create new dispensation (accepts multipart/form-data)
router.post('/dispensations', upload.single('photo'), async (req, res) => {
    try {
        // Anti-spam: check IP
        const clientIP = req.ip || req.connection.remoteAddress || 'unknown';
        const lastSubmitTime = recentSubmissions.get(clientIP);

        if (lastSubmitTime && (Date.now() - lastSubmitTime) < 30000) {
            if (req.file) {
                fs.unlinkSync(req.file.path);
            }
            return res.status(429).json({ error: 'Jangan Iseng Atuhh :(' });
        }

        // Record this submission
        recentSubmissions.set(clientIP, Date.now());

        const db = readDB();
        const trackingCode = generateTrackingCode();

        const newDispensation = {
            id: Date.now(),
            studentName: req.body.studentName,
            studentClass: req.body.studentClass,
            reason: req.body.reason,
            destination: req.body.destination || '',
            departureTime: req.body.departureTime,
            returnTime: req.body.returnTime,
            photoPath: req.file ? `/uploads/${req.file.filename}` : null,
            photoOriginalName: req.file ? req.file.originalname : null,
            trackingCode,
            status: 'pending',
            approvedBy: null,
            createdAt: new Date().toISOString(),
            returnedAt: null
        };

        db.dispensations.push(newDispensation);
        writeDB(db);

        // Send to Discord (non-blocking)
        sendDiscordWebhook(newDispensation).catch(err => {
            console.error('Discord webhook failed (non-blocking):', err);
        });

        res.status(201).json(newDispensation);
    } catch (error) {
        console.error('Error creating dispensation:', error);
        res.status(500).json({ error: 'Gagal membuat dispensasi. Silakan coba lagi.' });
    }
});

// Update dispensation
router.patch('/dispensations/:id', async (req, res) => {
    try {
        const db = readDB();
        const index = db.dispensations.findIndex(d => d.id === parseInt(req.params.id));

        if (index !== -1) {
            const oldStatus = db.dispensations[index].status;
            db.dispensations[index] = { ...db.dispensations[index], ...req.body };
            writeDB(db);

            // If status changed, send Discord update (non-blocking)
            const newStatus = db.dispensations[index].status;
            if (oldStatus === 'pending' && (newStatus === 'approved' || newStatus === 'rejected')) {
                sendDiscordUpdate(db.dispensations[index], newStatus, req.body.approvedBy || 'Guru').catch(err => {
                    console.error('Discord update failed (non-blocking):', err);
                });
            }

            res.json(db.dispensations[index]);
        } else {
            res.status(404).json({ error: 'Not found' });
        }
    } catch (error) {
        console.error('Error updating dispensation:', error);
        res.status(500).json({ error: 'Gagal mengupdate dispensasi.' });
    }
});

// ===== Teacher Authentication =====
router.get('/teachers', (req, res) => {
    const db = readDB();
    let teachers = db.teachers || [];

    // Filter by username and password if provided
    if (req.query.username && req.query.password) {
        teachers = teachers.filter(t =>
            t.username === req.query.username &&
            t.password === req.query.password
        );
    }

    // Remove password from response
    const safeTeachers = teachers.map(t => ({
        id: t.id,
        username: t.username,
        name: t.name,
        role: t.role
    }));

    res.json(safeTeachers);
});

// Serve uploaded files
app.use('/uploads', express.static(uploadsDir));

// ===== Start Server =====
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`\n🚀 Server berjalan di port ${PORT}`);
        console.log(`💬 Discord Webhook aktif`);
        console.log(`\n✅ Sistem siap digunakan!\n`);
    });
}

// Export for Vercel/Netlify serverless
module.exports = app;
module.exports.handler = serverless(app);
