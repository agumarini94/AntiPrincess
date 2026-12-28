import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import BASE_URL from '../config';

const API_URL = `${BASE_URL}/api`;

// Ideas rápidas: tocar una rellena el formulario
const PRESETS = [
    { name: "Move 10 minutes a day", description: "Any sport counts, even 10 minutes.", days: 7 },
    { name: "No junk food", description: "One day without junk food = one check-in.", days: 7 },
    { name: "Weekend digital detox", description: "Phone down. Check in when you did it.", days: 2 }
];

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
    const [form, setForm] = useState({ name: '', description: '', princess: 3, days: 7, money: 10, start: 'today' });
    const [isLoading, setIsLoading] = useState(false);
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
        } catch (err) {
            if (!silent) showMsg(errText(err, 'Could not load the group'));
        } finally {
            if (!silent) setIsLoading(false);
        }
    }, []);

    const openGroup = (id) => {
        setGroup(null);
        setGroupId(id);
        setView('group');
        loadGroup(id);
    };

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

    const applyPreset = (p) => setForm({ ...form, name: p.name, description: p.description, days: p.days });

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

    const handleCheckin = async () => {
        setIsLoading(true);
        try {
            await axios.post(`${API_URL}/challenges/${groupId}/checkin`);
            showMsg(`+${group.points_per_day} points! 💪`, 'success');
            await loadGroup(groupId, true);
        } catch (err) {
            showMsg(errText(err, 'Could not save'));
            await loadGroup(groupId, true);
        } finally {
            setIsLoading(false);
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

            {/* ---------- MENÚ ---------- */}
            {view === 'menu' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <button style={bigBtn} onClick={() => setView('create')}>➕ Create a challenge</button>
                    <button style={bigBtn} onClick={() => setView('join')}>🔑 Join with a code</button>
                    <button style={bigBtn} onClick={fetchMyChallenges} disabled={isLoading}>
                        {isLoading ? 'Loading...' : '📋 My challenges'}
                    </button>
                </div>
            )}

            {/* ---------- CREAR ---------- */}
            {view === 'create' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                        <span style={label}>Quick ideas (tap to fill)</span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            {PRESETS.map((p) => (
                                <button key={p.name} onClick={() => applyPreset(p)}
                                    style={{ padding: '6px 10px', borderRadius: '16px', fontSize: '0.8em' }}>{p.name}</button>
                            ))}
                        </div>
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
                        Each day you complete = +3 points. A missed day = 0. Best score at the end takes the pot.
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
                        <div key={c.id} style={{ ...card, cursor: 'pointer', borderColor: c.status === 'active' && !c.checked_in_today ? '#ffaa00' : '#444' }}
                            onClick={() => openGroup(c.id)}>
                            <strong>{c.name}</strong>
                            <div style={{ color: '#888', fontSize: '0.9em', marginTop: '4px' }}>
                                {statusText(c)} · {c.members} player{c.members === 1 ? '' : 's'} · {c.my_points} pts
                            </div>
                            {c.status === 'active' && (
                                <div style={{ marginTop: '6px', fontSize: '0.9em', color: c.checked_in_today ? '#00cc66' : '#ffaa00' }}>
                                    {c.checked_in_today ? '✅ Done today' : '⏳ Not done today yet'}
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

                    {/* Botón principal del día */}
                    {group.status === 'active' && (
                        group.me.checked_in_today ? (
                            <div>
                                <div style={{ ...bigBtn, background: '#0a3d1f', color: '#00ff88', textAlign: 'center', boxSizing: 'border-box' }}>✅ Done today (+{group.points_per_day})</div>
                                <button style={{ background: 'transparent', color: '#888', border: 'none', textDecoration: 'underline' }}
                                    onClick={handleUndo} disabled={isLoading}>Undo</button>
                            </div>
                        ) : (
                            <button style={{ ...bigBtn, background: '#00aa55', color: 'white', fontWeight: 'bold' }}
                                onClick={handleCheckin} disabled={isLoading}>
                                {isLoading ? 'Saving...' : `I did it today! (+${group.points_per_day})`}
                            </button>
                        )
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

                    {/* Ranking */}
                    <h4 style={{ textAlign: 'left', marginBottom: '4px' }}>Ranking</h4>
                    {group.members.map((m, i) => (
                        <div key={m.user_id} style={{
                            display: 'flex', alignItems: 'center', gap: '10px', padding: '10px',
                            border: m.is_me ? '1px solid #00ff88' : '1px solid #333', borderRadius: '10px', margin: '6px 0'
                        }}>
                            <div style={{ width: '24px', fontWeight: 'bold' }}>{i + 1}</div>
                            <div style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
                                <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {m.username}{m.is_me ? ' (you)' : ''}{m.is_creator ? ' 👑' : ''}
                                </div>
                                <div style={{ fontSize: '0.8em', color: '#888' }}>
                                    {group.status === 'active' && (m.checked_in_today ? '✅ done today · ' : '⬜ not yet today · ')}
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