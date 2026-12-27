import React, { useState } from "react";
import axios from "axios";
import BASE_URL from '../config';

const API_URL = `${BASE_URL}/api`;

const PRESET_FRIENDS_CHALLENGES = [
    { id: 'f1', name: "Group Run 5km", penalty: 20 },
    { id: 'f2', name: "Weekend Digital Detox", penalty: 50 },
    { id: 'f3', name: "No Junk Food for 7 days", penalty: 30 }
];

export default function FriendsTasks({ user }) {
    const [view, setView] = useState('menu');
    const [myChallenges, setMyChallenges] = useState([]);
    const [selectedChallenge, setSelectedChallenge] = useState(null);
    const [players, setPlayers] = useState([]);
    const [joinCode, setJoinCode] = useState(''); // --> Movido aqui para que funcione

    const [formData, setFormData] = useState({
        name: '',
        description: '',
        players: 2,
        days: 1,
        entryFee: 10,
        winners: 1
    });

    // 1. ESTADOS DE FEEDBACK --> reemplazan todos los alert() del componente
    const [isLoading, setIsLoading] = useState(false); // <-- true mientras espera respuesta del server
    const [msg, setMsg] = useState({ text: '', type: '' }); // <-- type puede ser 'error' o 'success'

    // Helper para mostrar un mensaje y que desaparezca solo despues de 3 segundos
    const showMsg = (text, type = 'error') => {
        setMsg({ text, type });
        setTimeout(() => setMsg({ text: '', type: '' }), 3000);
    };

    // 2. CARGAR MIS CHALLENGES --> trae los grupos en los que participa el usuario
    const fetchMyChallenges = async () => {
        if (!user?.id) return showMsg("Please login first");
        setIsLoading(true);
        try {
            const res = await axios.get(`${API_URL}/my-challenges/${user.id}`);
            setMyChallenges(res.data);
            setView('my_list');
        } catch (err) {
            showMsg("Error loading your challenges");
        } finally {
            setIsLoading(false);
        }
    };

    // 3. VER DETALLE DE UN CHALLENGE --> carga el ranking de jugadores
    const handleViewDetails = async (challenge) => {
        setSelectedChallenge(challenge);
        setIsLoading(true);
        try {
            const res = await axios.get(`${API_URL}/challenge-players/${challenge.id}`);
            setPlayers(res.data);
            setView('details');
        } catch (err) {
            console.error(err);
            showMsg("Error loading players");
        } finally {
            setIsLoading(false);
        }
    };

    // 4. ENVIAR PRUEBA DEL DIA --> suma un punto al usuario en ese challenge
    const handleSubmitProof = async () => {
        if (!user?.id) return;
        setIsLoading(true);
        try {
            await axios.post(`${API_URL}/submit-proof`, {
                challenge_id: selectedChallenge.id,
                user_id: user.id
            });
            showMsg("Point added! Keep it up.", 'success'); // <-- feedback en verde en lugar de alert
            handleViewDetails(selectedChallenge);
        } catch (err) {
            showMsg(err.response?.data?.error || "Error sending proof");
        } finally {
            setIsLoading(false);
        }
    };

    // 5. CREAR CHALLENGE NUEVO --> le devuelve el join_code para compartir con amigos
    const handleCreateChallenge = async () => {
        setIsLoading(true);
        try {
            const res = await axios.post(`${API_URL}/challenges`, {
                name: formData.name,
                description: formData.description,
                princess: formData.players,
                days: formData.days,
                money: formData.entryFee,
                winners: formData.winners,
                creator_id: user?.id || 1
            });
            // EXITO --> mostramos el codigo en pantalla y volvemos al menu
            showMsg(`Challenge created! Share this code with your friends: ${res.data.join_code}`, 'success');
            setView('menu');
        } catch (err) {
            showMsg("Error creating challenge");
        } finally {
            setIsLoading(false);
        }
    };

    // 6. UNIRSE A UN CHALLENGE CON CODIGO --> el usuario escribe el codigo que le pasaron
    const handleJoinChallenge = async () => {
        setIsLoading(true);
        try {
            await axios.post(`${API_URL}/challenges/join`, {
                user_id: user?.id || 1,
                join_code: joinCode
            });
            showMsg("Joined successfully!", 'success'); // <-- feedback en verde
            fetchMyChallenges();
        } catch (err) {
            showMsg("Invalid code or you already joined this challenge");
        } finally {
            setIsLoading(false);
        }
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData({ ...formData, [name]: value });
    };

    return (
        <div className="container">
            <h2>Challenge for Not Princess </h2>

            {/* MENSAJE DE FEEDBACK GLOBAL --> aparece en todos los views del componente */}
            {msg.text && (
                <p style={{
                    color: msg.type === 'success' ? '#00cc66' : '#ff4444',
                    fontWeight: 'bold',
                    marginBottom: '15px',
                    padding: '10px',
                    border: `1px solid ${msg.type === 'success' ? '#00cc66' : '#ff4444'}`,
                    borderRadius: '8px'
                }}>
                    {msg.type === 'success' ? '✅' : '❌'} {msg.text}
                </p>
            )}

            {view === 'menu' && (
                <div className="menu-container">
                    <button className="menu-button" onClick={() => setView('list')}> See our Challenges </button>
                    <button className="menu-button" onClick={() => setView('create')}> Create Challenge </button>
                    {/* MY CHALLENGES --> trae los datos del server al clickear */}
                    <button className="menu-button" onClick={fetchMyChallenges} disabled={isLoading}>
                        {isLoading ? 'Loading...' : 'My Challenges 🏆'}
                    </button>
                    <button className="menu-button" onClick={() => setView('join')}> Join with code </button>
                </div>
            )}

            {view === 'list' && (
                <div>
                    <h3>Our Suggested Challenges</h3>
                    {PRESET_FRIENDS_CHALLENGES.map(c => (
                        <div key={c.id} className="active-contract" style={{ marginBottom: '10px', padding: '10px', border: '1px solid red' }}>
                            <strong>{c.name}</strong> - Penalty: ${c.penalty}
                        </div>
                    ))}
                    <button className="btn-secondary" onClick={() => setView('menu')}>Back</button>
                </div>
            )}

            {view === 'my_list' && (
                <div>
                    <h3>My Groups</h3>
                    {myChallenges.length === 0 ? (
                        <p>You are not joined in any group</p>
                    ) : (
                        myChallenges.map(c => (
                            <div key={c.id} className="active-contract" style={{ marginBottom: '15px', padding: '15px', border: '2px solid #00ff00' }}>
                                <strong>{c.name}
                                    <p style={{ fontSize: '2em' }}>{c.description}</p>
                                    <div style={{ fontSize: '1em', marginTop: '10px' }}>
                                        💰 Pool: ${c.money * c.princess} | 🔑 Code: {c.join_code}
                                    </div>
                                </strong>
                                <button style={{ marginTop: '10px', width: '100%', padding: '5px' }} onClick={() => handleViewDetails(c)}>Upload Proof</button>
                            </div>
                        ))
                    )}
                    <button className="btn-secondary" onClick={() => setView('menu')}>Back</button>
                </div>
            )}

            {view === 'details' && selectedChallenge && (
                <div className="setup-section">
                    <h3>{selectedChallenge.name}</h3>
                    <p>{selectedChallenge.description}</p>
                    <div style={{ border: '1px solid #444', padding: '10px', borderRadius: '8px', margin: '20px 0' }}>
                        <h4>Group Ranking</h4>
                        {players.map((p, index) => (
                            <div key={index} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px', borderBottom: '1px solid #222' }}>
                                <span>{p.username} {p.is_eliminated ? '❌' : '👑'}</span>
                                <strong>{p.points || 0} Pts</strong>
                            </div>
                        ))}
                    </div>
                    <div style={{ border: '1px dotted #00ff00', padding: '20px', borderRadius: '8px', margin: '20px 0', textAlign: 'center' }}>
                        <h4>Submit your proof</h4>
                        <input type="file" accept="image/*" capture="camera" style={{ marginBottom: '15px' }} />
                        <br />
                        {/* BOTON DE SUBMIT --> se deshabilita mientras esta enviando */}
                        <button onClick={handleSubmitProof} disabled={isLoading}>
                            {isLoading ? 'Sending...' : 'Confirm Submission'}
                        </button>
                    </div>
                    <button className="btn-secondary" onClick={() => setView('my_list')}> Back </button>
                </div>
            )}

            {view === 'create' && (
                <div className="setup-section" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <h3>Configure Group Bet</h3>
                    <label>Challenge Name:</label>
                    <input name="name" type="text" value={formData.name} onChange={handleChange} />
                    <label>Description:</label>
                    <textarea name="description" value={formData.description} onChange={handleChange} style={{ padding: '10px', borderRadius: '8px', background: '#222', color: 'white', minHeight: '80px' }} />
                    <label>How many princess?</label>
                    <input name="players" type="number" value={formData.players} onChange={handleChange} />
                    <label>Days:</label>
                    <input name="days" type="number" value={formData.days} onChange={handleChange} />
                    <label>Entry Fee ($):</label>
                    <input name="entryFee" type="number" value={formData.entryFee} onChange={handleChange} />
                    {/* BOTON DE CREAR --> se deshabilita mientras espera respuesta del server */}
                    <button onClick={handleCreateChallenge} disabled={isLoading}>
                        {isLoading ? 'Creating...' : 'START COMPETITION'}
                    </button>
                    <button className="btn-secondary" onClick={() => setView('menu')}>Cancel</button>
                </div>
            )}

            {view === 'join' && (
                <div className="setup-section" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <h3>Join a Challenge</h3>
                    <input
                        type="text"
                        placeholder="Ex: AB1234"
                        style={{ textTransform: 'uppercase', padding: '10px' }}
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    />
                    {/* BOTON DE UNIRSE --> se deshabilita mientras espera respuesta */}
                    <button onClick={handleJoinChallenge} disabled={isLoading}>
                        {isLoading ? 'Joining...' : 'JOIN NOW'}
                    </button>
                    <button className="btn-secondary" onClick={() => setView('menu')}>Back</button>
                </div>
            )}
        </div>
    );
}
