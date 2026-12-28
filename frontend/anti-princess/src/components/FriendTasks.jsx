import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import BASE_URL from '../config';

const API_URL = `${BASE_URL}/api`;

// Tipos de desafío: cada uno define qué foto sirve como prueba
const TYPES = {
    sport: {
        label: '🏃 Sport',
        name: 'Move 10 minutes a day',
        description: 'Do at least 10 minutes of sport every day.',
        proof: 'Photo of your watch or fitness app showing today\'s workout (at least 10 minutes).'
    },
    instagram: {
        label: '📵 Instagram max 2h',
        name: 'Instagram max 2 hours a day',
        description: 'Keep Instagram under 2 hours per day.',
        proof: 'Screenshot of Screen Time / Digital Wellbeing showing today\'s Instagram usage (under 2 hours).'
    }
};

// Confeti sin librerías: 40 papelitos que caen y desaparecen solos
function Confetti() {
    const colors = ['#ff4d6d', '#ffd23f', '#00c2a8', '#4d8bff', '#b66dff'];
    return (
        <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 9999 }}>
            <style>{`@keyframes ap-fall { 0% { transform: translateY(-20px) rotate(0deg); opacity: 1; } 100% { transform: translateY(105vh) rotate(720deg); opacity: 0.9; } }`}</style>
            {Array.from({ length: 40 }).map((_, i) => (
                <span key={i} style={{
                    position: 'absolute', top: 0, left: `${(i * 97) % 100}%`, width: '8px', height: '14px',
                    background: colors[i % colors.length], borderRadius: '2px',
                    animation: `ap-fall ${1.6 + (i % 5) * 0.35}s ease-in ${(i % 8) * 0.08}s forwards`
                }} />
            ))}
        </div>
    );
}

const urlBase64ToUint8Array = (base64) => {
    const padding = '='.repeat((4 - (base64.length % 4)) % 4);
    const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};

// Reduce la foto a ~900px y la pasa a JPEG liviano antes de enviarla
const compressImage = (file) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
        const scale = Math.min(1, 900 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    img.src = url;
});

const card = { border: '1px solid #444', borderRadius: '10px', padding: '14px', margin: '12px 0', textAlign: 'left' };
const input = { padding: '10px', borderRadius: '8px', background: '#222', color: 'white', border: '1px solid #444', width: '100%' };
const label = { fontSize: '0.85em', color: '#888', marginBottom: '4px', display: 'block', textAlign: 'left' };
const bigBtn = { width: '100%', padding: '14px', fontSize: '1.1em', borderRadius: '10px', margin: '6px 0' };

const money = (n) => `₪${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

const statusText = (g) => {
    if (g.status === 'upcoming') return g.starts_in_days === 1 ? 'Starts tomorrow' : `Starts in ${g.starts_in_days} days`;
    if (g.status === 'finished') return 'Finished';
    return `Day ${g.day_number} of ${g.days}`;
};

export default function FriendsTasks({ user }) {
    const [view, setView] = useState('menu'); // menu | create | join | my_list | group
    const [myChallenges, setMyChallenges] = useState([]);
    const [group, setGroup] = useState(null);
    const [groupId, setGroupId] = useState(null);
    const [joinCode, setJoinCode] = useState('');
    const [form, setForm] = useState({ name: TYPES.sport.name, description: TYPES.sport.description, princess: 3, days: 7, money: 10, start: 'today', type: 'sport' });
    const [isLoading, setIsLoading] = useState(false);
    const [proofs, setProofs] = useState([]);       // pruebas de otros esperando mi voto
    const [wall, setWall] = useState({ open: false, photos: [], has_more: false, loading: false });
    const [remindersOn, setRemindersOn] = useState(false);
    const [celebrate, setCelebrate] = useState(false);
    const prevStatus = useRef(undefined);
    const [photo, setPhoto] = useState(null);       // foto elegida (ya comprimida) antes de enviar
    const [msg, setMsg] = useState({ text: '', type: '' });

    const showMsg = (text, type = 'error') => {
        setMsg({ text, type });
        setTimeout(() => setMsg({ text: '', type: '' }), 4000);
    };
    const errText = (err, fallback) => err?.response?.data?.error || fallback;

    // --- Cargar el grupo abierto (sin parpadeos cuando es refresco automático) ---
    const loadGroup = useCallback(async (id, silent = false) => {
        if (!silent) setIsLoading(true);
        try {
            const res = await axios.get(`${API_URL}/challenges/${id}`);
            setGroup(res.data);
            if (res.data.to_vote > 0) {
                const p = await axios.get(`${API_URL}/challenges/${id}/proofs`);
                setProofs(p.data);
            } else {
                setProofs([]);
            }
        } catch (err) {
            if (!silent) showMsg(errText(err, 'Could not load the group'));
        } finally {
            if (!silent) setIsLoading(false);
        }
    }, []);

    const openGroup = (id) => {
        setGroup(null);
        setProofs([]);
        setPhoto(null);
        prevStatus.current = undefined;
        setWall({ open: false, photos: [], has_more: false, loading: false });
        setGroupId(id);
        setView('group');
        loadGroup(id);
    };

    // Confeti cuando tu prueba pasa a aprobada (no al abrir la pantalla)
    useEffect(() => {
        if (!group) return;
        const now = group.me.today_status || null;
        if (prevStatus.current !== undefined && prevStatus.current !== 'completed' && now === 'completed') {
            setCelebrate(true);
            setTimeout(() => setCelebrate(false), 3500);
        }
        prevStatus.current = now;
    }, [group]);

    // Refresco automático cada 30 s mientras estás mirando un grupo
    useEffect(() => {
        if (view !== 'group' || !groupId) return;
        const t = setInterval(() => loadGroup(groupId, true), 30000);
        return () => clearInterval(t);
    }, [view, groupId, loadGroup]);

    const fetchMyChallenges = async () => {
        if (!user?.id) return showMsg('Please login first');
        setIsLoading(true);
        try {
            const res = await axios.get(`${API_URL}/my-challenges/${user.id}`);
            setMyChallenges(res.data);
            setView('my_list');
        } catch (err) {
            showMsg(errText(err, 'Error loading your challenges'));
        } finally {
            setIsLoading(false);
        }
    };

    const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

    const pickType = (type) => setForm({ ...form, type, name: TYPES[type].name, description: TYPES[type].description });

    const handleCreate = async () => {
        setIsLoading(true);
        try {
            const res = await axios.post(`${API_URL}/challenges`, {
                ...form,
                princess: Number(form.princess),
                days: Number(form.days),
                money: Number(form.money),
                winners: 1
            });
            showMsg('Group created!', 'success');
            openGroup(res.data.id);
        } catch (err) {
            showMsg(errText(err, 'Could not create the group'));
            setIsLoading(false);
        }
    };

    const handleJoin = async () => {
        if (!joinCode.trim()) return showMsg('Enter the invite code');
        setIsLoading(true);
        try {
            const res = await axios.post(`${API_URL}/challenges/join`, { join_code: joinCode });
            setJoinCode('');
            showMsg(res.data.already_joined ? 'You were already in this group' : 'You joined the group!', 'success');
            openGroup(res.data.challenge_id);
        } catch (err) {
            showMsg(errText(err, 'Could not join'));
            setIsLoading(false);
        }
    };

    const handlePickPhoto = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
            setPhoto(await compressImage(file));
        } catch {
            showMsg('Could not read that photo, try another one');
        }
    };

    const handleCheckin = async () => {
        if (!photo) return showMsg('Add a photo first');
        setIsLoading(true);
        try {
            const res = await axios.post(`${API_URL}/challenges/${groupId}/checkin`, { image: photo });
            setPhoto(null);
            showMsg(res.data.message, 'success');
            await loadGroup(groupId, true);
        } catch (err) {
            showMsg(errText(err, 'Could not save'));
            await loadGroup(groupId, true);
        } finally {
            setIsLoading(false);
        }
    };

    const loadWall = async (reset = false) => {
        setWall((w) => ({ ...w, loading: true, open: true }));
        try {
            const offset = reset ? 0 : wall.photos.length;
            const res = await axios.get(`${API_URL}/challenges/${groupId}/wall?offset=${offset}`);
            setWall((w) => ({ open: true, loading: false, has_more: res.data.has_more, photos: reset ? res.data.photos : [...w.photos, ...res.data.photos] }));
        } catch (err) {
            setWall((w) => ({ ...w, loading: false }));
            showMsg(errText(err, 'Could not load photos'));
        }
    };

    // ¿Este celular ya tiene los recordatorios activados?
    useEffect(() => {
        (async () => {
            try {
                if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
                const reg = await navigator.serviceWorker.ready;
                setRemindersOn(Boolean(await reg.pushManager.getSubscription()));
            } catch { /* sin soporte: el botón mostrará la ayuda */ }
        })();
    }, []);

    const enableReminders = async () => {
        if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
            return showMsg('To get reminders on iPhone: open the app from your Home Screen icon (Share → Add to Home Screen).');
        }
        try {
            const perm = await Notification.requestPermission();
            if (perm !== 'granted') return showMsg('Notifications are blocked. Allow them in your phone settings.');
            const reg = await navigator.serviceWorker.ready;
            const keyRes = await axios.get(`${API_URL}/push/public-key`);
            const sub = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(keyRes.data.key)
            });
            await axios.post(`${API_URL}/push/subscribe`, sub.toJSON());
            setRemindersOn(true);
            await axios.post(`${API_URL}/push/test`);
            showMsg('Reminders on! You should get a test notification now.', 'success');
        } catch (err) {
            showMsg(errText(err, 'Could not turn on reminders'));
        }
    };

    const disableReminders = async () => {
        try {
            const reg = await navigator.serviceWorker.ready;
            const sub = await reg.pushManager.getSubscription();
            if (sub) {
                await axios.delete(`${API_URL}/push/subscribe`, { data: { endpoint: sub.endpoint } });
                await sub.unsubscribe();
            }
            setRemindersOn(false);
            showMsg('Reminders off', 'success');
        } catch (err) {
            showMsg(errText(err, 'Could not turn off reminders'));
        }
    };

    const handleVote = async (proof, approve) => {
        try {
            await axios.post(`${API_URL}/challenges/${groupId}/proofs/${proof.id}/vote`, { approve });
            showMsg(approve ? 'Approved ✅' : 'Rejected ❌', 'success');
            await loadGroup(groupId, true);
        } catch (err) {
            showMsg(errText(err, 'Could not save your vote'));
            await loadGroup(groupId, true);
        }
    };

    const handleUndo = async () => {
        setIsLoading(true);
        try {
            await axios.delete(`${API_URL}/challenges/${groupId}/checkin`);
            await loadGroup(groupId, true);
        } catch (err) {
            showMsg(errText(err, 'Could not undo'));
        } finally {
            setIsLoading(false);
        }
    };

    const togglePaid = async (member) => {
        try {
            await axios.patch(`${API_URL}/challenges/${groupId}/members/${member.user_id}/paid`, { paid: !member.paid });
            await loadGroup(groupId, true);
        } catch (err) {
            showMsg(errText(err, 'Could not update payment'));
        }
    };

    const inviteText = () =>
        group ? `Join my challenge "${group.name}" on AntiPrincess! Invite code: ${group.join_code}` : '';

    const copyCode = async () => {
        try {
            await navigator.clipboard.writeText(group.join_code);
            showMsg('Code copied', 'success');
        } catch {
            showMsg(`Your code: ${group.join_code}`, 'success');
        }
    };

    const backBtn = (to, text = '← Back') => (
        <button style={{ marginTop: '14px', background: 'transparent', color: '#888', border: '1px solid #444', padding: '8px 14px', borderRadius: '8px' }}
            onClick={() => { setView(to); if (to === 'my_list') fetchMyChallenges(); }}>
            {text}
        </button>
    );

    const messageBox = msg.text && (
        <p style={{ color: msg.type === 'success' ? '#00cc66' : '#ff4444', margin: '10px 0', fontWeight: 'bold' }}>{msg.text}</p>
    );

    // =================== RENDER ===================
    return (
        <div style={{ maxWidth: '520px', margin: '0 auto', padding: '10px', boxSizing: 'border-box' }}>
            <h2>👯 Group Challenges</h2>
            {messageBox}
            {celebrate && <Confetti />}

            {/* ---------- MENÚ ---------- */}
            {view === 'menu' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <button style={bigBtn} onClick={() => setView('create')}>➕ Create a challenge</button>
                    <button style={bigBtn} onClick={() => setView('join')}>🔑 Join with a code</button>
                    <button style={bigBtn} onClick={fetchMyChallenges} disabled={isLoading}>
                        {isLoading ? 'Loading...' : '📋 My challenges'}
                    </button>
                    <button style={{ ...bigBtn, background: 'transparent', border: '1px dashed #888' }}
                        onClick={remindersOn ? disableReminders : enableReminders}>
                        {remindersOn ? '🔔 Daily reminders: ON (tap to turn off)' : '🔕 Turn on daily reminders'}
                    </button>
                </div>
            )}

            {/* ---------- CREAR ---------- */}
            {view === 'create' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                        <span style={label}>Challenge type (decides what proof is needed)</span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            {Object.entries(TYPES).map(([key, t]) => (
                                <button key={key} onClick={() => pickType(key)}
                                    style={{ padding: '8px 12px', borderRadius: '16px', border: form.type === key ? '2px solid #00aa55' : '1px solid #444' }}>
                                    {t.label}
                                </button>
                            ))}
                        </div>
                        <p style={{ color: '#888', fontSize: '0.8em', margin: '6px 0 0', textAlign: 'left' }}>Proof: {TYPES[form.type].proof}</p>
                    </div>
                    <div>
                        <label style={label}>Name</label>
                        <input name="name" value={form.name} onChange={handleChange} style={input} placeholder="e.g. Move 10 minutes a day" />
                    </div>
                    <div>
                        <label style={label}>Description (what counts as "done"?)</label>
                        <textarea name="description" value={form.description} onChange={handleChange}
                            style={{ ...input, minHeight: '70px' }} />
                    </div>
                    <div style={{ display: 'flex', gap: '10px' }}>
                        <div style={{ flex: 1 }}>
                            <label style={label}>Days</label>
                            <input type="number" min="1" max="365" name="days" value={form.days} onChange={handleChange} style={input} />
                        </div>
                        <div style={{ flex: 1 }}>
                            <label style={label}>Max players</label>
                            <input type="number" min="2" max="50" name="princess" value={form.princess} onChange={handleChange} style={input} />
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: '10px' }}>
                        <div style={{ flex: 1 }}>
                            <label style={label}>Entry fee (₪ each)</label>
                            <input type="number" min="0" name="money" value={form.money} onChange={handleChange} style={input} />
                        </div>
                        <div style={{ flex: 1 }}>
                            <label style={label}>Starts</label>
                            <select name="start" value={form.start} onChange={handleChange} style={input}>
                                <option value="today">Today</option>
                                <option value="tomorrow">Tomorrow</option>
                            </select>
                        </div>
                    </div>
                    <p style={{ color: '#888', fontSize: '0.85em', margin: 0, textAlign: 'left' }}>
                        Each day you complete = +3 points (after your friends approve your photo). A missed day = 0. Best score takes the pot.
                        Money is paid between friends (Bit or cash) – the app only keeps track.
                    </p>
                    <button style={bigBtn} onClick={handleCreate} disabled={isLoading}>
                        {isLoading ? 'Creating...' : 'Create challenge'}
                    </button>
                    {backBtn('menu')}
                </div>
            )}

            {/* ---------- UNIRSE ---------- */}
            {view === 'join' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <label style={label}>Invite code from your friend</label>
                    <input value={joinCode} onChange={(e) => setJoinCode(e.target.value)}
                        style={{ ...input, textTransform: 'uppercase', textAlign: 'center', fontSize: '1.4em', letterSpacing: '4px' }}
                        placeholder="ABC123" autoCapitalize="characters" />
                    <button style={bigBtn} onClick={handleJoin} disabled={isLoading}>
                        {isLoading ? 'Joining...' : 'Join group'}
                    </button>
                    {backBtn('menu')}
                </div>
            )}

            {/* ---------- MIS DESAFÍOS ---------- */}
            {view === 'my_list' && (
                <div>
                    {myChallenges.length === 0 && <p>You are not in any challenge yet.</p>}
                    {myChallenges.map((c) => (
                        <div key={c.id} style={{ ...card, cursor: 'pointer', borderColor: c.status === 'active' && c.today_status !== 'completed' ? '#ffaa00' : '#444' }}
                            onClick={() => openGroup(c.id)}>
                            <strong>{c.name}</strong>
                            <div style={{ color: '#888', fontSize: '0.9em', marginTop: '4px' }}>
                                {statusText(c)} · {c.members} player{c.members === 1 ? '' : 's'} · {c.my_points} pts
                            </div>
                            {c.status === 'active' && (
                                <div style={{ marginTop: '6px', fontSize: '0.9em', color: c.today_status === 'completed' ? '#00cc66' : '#ffaa00' }}>
                                    {c.today_status === 'completed' ? '✅ Done today' : c.today_status === 'pending' ? '⏳ Waiting approval' : '📷 Proof needed today'}
                                </div>
                            )}
                        </div>
                    ))}
                    {backBtn('menu')}
                </div>
            )}

            {/* ---------- PANTALLA DEL GRUPO ---------- */}
            {view === 'group' && !group && <p>{isLoading ? 'Loading...' : 'Could not load this group.'}</p>}

            {view === 'group' && group && (
                <div>
                    <h3 style={{ margin: '4px 0' }}>{group.name}</h3>
                    {group.description && <p style={{ color: '#888', margin: '4px 0' }}>{group.description}</p>}
                    <p style={{ margin: '4px 0', fontWeight: 'bold' }}>{statusText(group)}</p>

                    {/* Código de invitación */}
                    {group.status !== 'finished' && (
                        <div style={{ ...card, textAlign: 'center', borderStyle: 'dashed' }}>
                            <div style={{ color: '#888', fontSize: '0.85em' }}>Invite code ({group.members.length}/{group.max_players} joined)</div>
                            <div style={{ fontSize: '2em', letterSpacing: '6px', fontWeight: 'bold', margin: '6px 0' }}>{group.join_code}</div>
                            <div style={{ display: 'flex', gap: '8px' }}>
                                <button style={{ flex: 1, padding: '10px', borderRadius: '8px' }} onClick={copyCode}>📋 Copy</button>
                                <a style={{ flex: 1, padding: '10px', borderRadius: '8px', background: '#25D366', color: 'white', textDecoration: 'none', fontWeight: 'bold', boxSizing: 'border-box' }}
                                    href={`https://wa.me/?text=${encodeURIComponent(inviteText())}`} target="_blank" rel="noreferrer">
                                    WhatsApp
                                </a>
                            </div>
                        </div>
                    )}

                    {/* Pozo */}
                    <div style={card}>
                        <strong>💰 Pot: {money(group.pool.total)}</strong>
                        <div style={{ color: '#888', fontSize: '0.9em', marginTop: '4px' }}>
                            {money(group.pool.per_player)} × {group.pool.players} players · paid {group.pool.paid_count}/{group.pool.players}
                        </div>
                    </div>

                    {/* Aviso de lo que se juega hoy */}
                    {group.status === 'active' && !group.me.today_status && group.pool.per_player > 0 && (
                        <p style={{ color: '#d33', fontWeight: 'bold', margin: '8px 0' }}>
                            ⚠️ No proof today = 0 points{group.me.points > 0 ? ' and your lead can slip' : ''}.
                        </p>
                    )}

                    {/* Prueba del día */}
                    {group.status === 'active' && (
                        <div style={card}>
                            {group.me.today_status === 'completed' && (
                                <div style={{ color: '#00aa55', fontWeight: 'bold', textAlign: 'center' }}>✅ Done today (+{group.points_per_day})</div>
                            )}
                            {group.me.today_status === 'pending' && (
                                <div style={{ textAlign: 'center' }}>
                                    <div style={{ fontWeight: 'bold' }}>⏳ Waiting for your friends to approve</div>
                                    <button style={{ marginTop: '8px', background: 'transparent', color: '#888', border: 'none', textDecoration: 'underline' }}
                                        onClick={handleUndo} disabled={isLoading}>Withdraw and send another</button>
                                </div>
                            )}
                            {(!group.me.today_status || group.me.today_status === 'rejected') && (
                                <div>
                                    {group.me.today_status === 'rejected' && (
                                        <p style={{ color: '#d33', fontWeight: 'bold', marginTop: 0 }}>❌ Your last photo was rejected. Send a new one.</p>
                                    )}
                                    <p style={{ margin: '0 0 8px', fontSize: '0.9em' }}>{TYPES[group.type]?.proof || 'Add a photo as proof.'}</p>
                                    {photo && <img src={photo} alt="proof preview" style={{ width: '100%', borderRadius: '8px', marginBottom: '8px' }} />}
                                    <label style={{ ...bigBtn, display: 'block', textAlign: 'center', border: '1px dashed #888', boxSizing: 'border-box', cursor: 'pointer' }}>
                                        {photo ? '🔄 Change photo' : '📷 Add photo'}
                                        <input type="file" accept="image/*" onChange={handlePickPhoto} style={{ display: 'none' }} />
                                    </label>
                                    <button style={{ ...bigBtn, background: photo ? '#00aa55' : '#999', color: 'white', fontWeight: 'bold' }}
                                        onClick={handleCheckin} disabled={isLoading || !photo}>
                                        {isLoading ? 'Sending...' : `Send proof (+${group.points_per_day})`}
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Pruebas de amigos para votar */}
                    {proofs.length > 0 && (
                        <div style={{ ...card, borderColor: '#ffaa00' }}>
                            <strong>🗳️ Friends waiting for your vote ({proofs.length})</strong>
                            {proofs.map((p) => (
                                <div key={p.id} style={{ marginTop: '12px' }}>
                                    <div style={{ marginBottom: '6px' }}>{p.username} · {p.day}</div>
                                    <img src={p.image} alt={`proof from ${p.username}`} style={{ width: '100%', borderRadius: '8px' }} />
                                    <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                                        <button style={{ flex: 1, padding: '10px', borderRadius: '8px', background: '#00aa55', color: 'white' }} onClick={() => handleVote(p, true)}>👍 Approve</button>
                                        <button style={{ flex: 1, padding: '10px', borderRadius: '8px', background: '#d33', color: 'white' }} onClick={() => handleVote(p, false)}>👎 Reject</button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Resultados */}
                    {group.results && (
                        <div style={{ ...card, borderColor: '#ffcc00' }}>
                            <strong>🏆 Final result</strong>
                            {group.results.refund ? (
                                <p>Nobody scored, so everyone gets their {money(group.pool.per_player)} back.</p>
                            ) : (
                                group.results.winners.map((w) => (
                                    <p key={w.user_id} style={{ margin: '6px 0' }}>
                                        🥇 {w.username}{w.user_id === user?.id ? ' (you)' : ''} wins {money(w.amount)}
                                    </p>
                                ))
                            )}
                            <p style={{ color: '#888', fontSize: '0.85em' }}>Settle up outside the app (Bit or cash).</p>
                        </div>
                    )}

                    {/* Podio */}
                    {group.members.length >= 2 && group.members[0].points > 0 && (
                        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: '8px', margin: '16px 0 4px' }}>
                            {[1, 0, 2].map((idx) => {
                                const m = group.members[idx];
                                if (!m || m.points === 0) return <div key={idx} style={{ flex: 1 }} />;
                                const heights = [90, 65, 50];
                                return (
                                    <div key={m.user_id} style={{ flex: 1, textAlign: 'center', minWidth: 0 }}>
                                        <div style={{ fontSize: '1.6em' }}>{['🥇', '🥈', '🥉'][idx]}</div>
                                        <div style={{ fontSize: '0.85em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.username}{m.is_me ? ' (you)' : ''}</div>
                                        <div style={{ height: `${heights[idx]}px`, background: ['#ffcc00', '#c0c0c0', '#cd7f32'][idx], borderRadius: '8px 8px 0 0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '1.3em', color: '#222' }}>
                                            {m.points}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* Ranking */}
                    <h4 style={{ textAlign: 'left', marginBottom: '4px' }}>Ranking</h4>
                    {group.members.map((m, i) => (
                        <div key={m.user_id} style={{
                            display: 'flex', alignItems: 'center', gap: '10px', padding: '10px',
                            border: m.is_me ? '1px solid #00ff88' : '1px solid #333', borderRadius: '10px', margin: '6px 0'
                        }}>
                            <div style={{ width: '28px', fontWeight: 'bold' }}>{m.points > 0 && i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</div>
                            <div style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
                                <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {m.username}{m.is_me ? ' (you)' : ''}{m.is_creator ? ' 👑' : ''}{m.streak > 1 ? ` 🔥${m.streak}` : ''}
                                </div>
                                <div style={{ fontSize: '0.8em', color: '#888' }}>
                                    {group.status === 'active' && ({ completed: '✅ done today · ', pending: '⏳ waiting approval · ', rejected: '❌ rejected · ' }[m.today_status] || '⬜ not yet today · ')}
                                    {m.check_ins} day{m.check_ins === 1 ? '' : 's'} · {m.paid ? '💵 paid' : 'not paid'}
                                </div>
                            </div>
                            <div style={{ fontWeight: 'bold', fontSize: '1.2em' }}>{m.points}</div>
                            {group.is_creator && (
                                <button onClick={() => togglePaid(m)} style={{ padding: '6px 8px', fontSize: '0.75em', borderRadius: '6px' }}>
                                    {m.paid ? 'Unmark' : 'Mark paid'}
                                </button>
                            )}
                        </div>
                    ))}

                    {/* Muro de fotos */}
                    <div style={{ margin: '16px 0 4px' }}>
                        {!wall.open ? (
                            <button style={{ ...bigBtn, background: 'transparent', border: '1px solid #888' }} onClick={() => loadWall(true)}>
                                📸 Photo wall
                            </button>
                        ) : (
                            <div>
                                <h4 style={{ textAlign: 'left', margin: '0 0 8px' }}>📸 Photo wall</h4>
                                {wall.photos.length === 0 && !wall.loading && <p style={{ color: '#888' }}>No approved photos yet.</p>}
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                                    {wall.photos.map((p) => (
                                        <div key={p.id} style={{ minWidth: 0 }}>
                                            <img src={p.image} alt={`proof from ${p.username}`} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: '8px' }} />
                                            <div style={{ fontSize: '0.75em', color: '#888', textAlign: 'left' }}>{p.username} · {p.day.slice(5)}</div>
                                        </div>
                                    ))}
                                </div>
                                {wall.has_more && (
                                    <button style={{ ...bigBtn, marginTop: '10px' }} onClick={() => loadWall(false)} disabled={wall.loading}>
                                        {wall.loading ? 'Loading...' : 'Show more'}
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                        {backBtn('my_list', '← My challenges')}
                        <button style={{ marginTop: '14px', padding: '8px 14px', borderRadius: '8px' }}
                            onClick={() => loadGroup(groupId)} disabled={isLoading}>🔄 Refresh</button>
                    </div>
                </div>
            )}
        </div>
    );
}