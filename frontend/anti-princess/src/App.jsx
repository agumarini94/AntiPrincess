import React, { useState, useEffect, useContext } from 'react';
import { Routes, Route, useNavigate } from 'react-router-dom';
import { ThemeContext } from './context/ThemeContext';
import './App.css';
import Tasks from './components/Tasks';
import UserAntiPrinc from './components/UserAntiPrinc';
import ErrorBoundary from './components/ErrorBoundary';
import PrincessMode from './components/PrincessMode';
import HardTasks from './components/HardTasks';
import FriendsTasks from './components/FriendTasks';
import CouplesTasks from './components/CoupleTasks';
import Login from './components/Login';
import Boring from './components/Boring';

function App() {
  const [user, setUser] = useState(null);
  const navigate = useNavigate();
  const { bgColor, setBgColor, textColor, setTextColor } = useContext(ThemeContext);

  // 1. RESTAURAR SESION AL REFRESCAR --> al arrancar la app, revisamos si habia una sesion activa
  useEffect(() => {
    const token = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user'); // <-- guardamos el user al hacer login

    if (token && savedUser) {
      // Decodificamos el payload del JWT (la parte del medio, en base64) para ver si expiró
      // El JWT tiene 3 partes separadas por punto: header.payload.signature
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        const isExpired = payload.exp * 1000 < Date.now(); // <-- exp viene en segundos, Date.now() en ms

        if (isExpired) {
          // TOKEN VENCIDO --> limpiamos todo y mostramos el login
          localStorage.removeItem('token');
          localStorage.removeItem('user');
        } else {
          // TOKEN VALIDO --> restauramos el usuario y entramos directo sin pedir login
          setUser(JSON.parse(savedUser));
        }
      } catch (e) {
        // Si el token esta corrupto o malformado, limpiamos todo
        localStorage.removeItem('token');
        localStorage.removeItem('user');
      }
    }
  }, []); // <-- el [] hace que esto corra solo una vez, cuando la app monta

  // 2. LOGIN EXITOSO --> guardamos token Y user en localStorage para poder restaurar la sesion
  const handleLoginSuccess = (userData) => {
    localStorage.setItem('user', JSON.stringify(userData)); // <-- guardamos el user junto al token
    setUser(userData);
  };

  const handleLogout = () => {
    // LOGOUT --> limpiamos todo del localStorage, no solo el token
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    navigate('/');
  };

  return (
    <div style={{
      backgroundColor: bgColor,
      color: textColor,
      minHeight: '100vh',
      width: '100vw',
      transition: '0.3s',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center'
    }}>

      {!user ? (
        // LOGIN --> pasamos el nuevo handler que tambien guarda el user en localStorage
        <Login onLoginSuccess={handleLoginSuccess} />
      ) : (
        <>
          {/* BARRA DE USUARIO LOGUEADO --> usamos la clase topbar del App.css para que sea responsive en celular */}
          <div className="topbar">
            <span>Welcome, <strong>{user?.username}</strong></span>
            <button onClick={handleLogout} style={{ background: '#ff4444', border: 'none', color: 'white', borderRadius: '5px', padding: '5px 10px', cursor: 'pointer' }}>
              Logout
            </button>
          </div>

          {/* SECTOR DE CONFIGURACIÓN DE COLORES --> usamos la clase color-panel para que en celular pase a columna */}
          <div className="color-panel">
            <div className="color-panel-group">
              <label className="color-panel-label">Background:</label>
              <input type="text" placeholder="ej: black" onChange={(e) => setBgColor(e.target.value)} className="color-panel-input" />
            </div>
            <div className="color-panel-group">
              <label className="color-panel-label">LetterColor:</label>
              <input type="text" placeholder="ej: yellow" onChange={(e) => setTextColor(e.target.value)} className="color-panel-input" />
            </div>
          </div>

          <h1>Anti - Princess 🚫👑</h1>

          {/* DESCRIPCION --> usamos la clase description-card para que tenga menos margen en celular */}
          <div className="description-card">
            <p style={{ fontSize: '18px', lineHeight: '1.6', color: '#ccc', fontStyle: 'italic' }}>
              Bored or stuck? This app is built to **push you into action.**
            </p>
          </div>

          <ErrorBoundary>
            <Routes>
              <Route path='/' element={
                <div className="menu-container">
                  <button className="menu-button" onClick={() => navigate('/user')}>Create your Anti-Princess 😎</button>
                  <button className="menu-button" onClick={() => navigate('/boring')}>I'm bored, what can I do? 🔋</button>
                  <button className="menu-button" onClick={() => navigate('/coupleTasks')}>Create Tasks for couples</button>
                  <button className="menu-button" onClick={() => navigate('/groupPrincess')}>Challenge for group of princess</button>
                  <button className="menu-button" onClick={() => navigate('/hardTasks')}>Do a very hard Task🔥</button>
                  <button className="menu-button" onClick={() => navigate('/admin')}>Add more tasks 💪🏻</button>
                  <button className="menu-button" onClick={() => navigate('/princess')}>I want to be a Princess 👑✨</button>
                </div>
              } />

              <Route path='/user' element={<UserAntiPrinc />} />
              <Route path="/boring" element={<Boring user={user} />} />
              <Route path='/admin' element={<Tasks user={user} />} />
              <Route path="/princess" element={<PrincessMode />} />
              <Route path='/hardTasks' element={<HardTasks />} />
              <Route path='/groupPrincess' element={<FriendsTasks user={user} />} />
              <Route path='/coupleTasks' element={<CouplesTasks />} />
            </Routes>
          </ErrorBoundary>

          <button onClick={() => navigate('/')} style={{ marginTop: '40px', fontSize: '20px', cursor: 'pointer', background: 'transparent', color: 'inherit', border: '1px solid #444', padding: '10px 20px', borderRadius: '8px' }}>
            Go back to IndexPage
          </button>
        </>
      )}
    </div>
  );
}

export default App;
