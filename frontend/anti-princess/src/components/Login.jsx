import { useState } from 'react';
import axios from 'axios';
import API_URL from '../config';


export default function Login({ onLoginSuccess }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [username, setUsername] = useState('');
    //esto es para saber si el usuario se esta registrando o logeando
    const [isRegistrering, setIsRegistering] = useState(false);

    // 1. ESTADOS DE FEEDBACK --> para mostrarle al usuario que esta pasando sin usar alert()
    const [isLoading, setIsLoading] = useState(false);   // <-- true mientras espera respuesta del server
    const [errorMsg, setErrorMsg] = useState('');         // <-- guarda el mensaje de error si algo falla
    const [successMsg, setSuccessMsg] = useState('');     // <-- guarda el mensaje de exito (ej: cuenta creada)

    const handleSubmit = async (e) => {
        e.preventDefault();

        // Limpiamos los mensajes anteriores antes de intentar de nuevo
        setErrorMsg('');
        setSuccessMsg('');
        setIsLoading(true); // <-- bloqueamos el boton para que no haga doble click

        //la linea de abajo, dice --> endpoint vale register o login, depende lo que el usuario este haciendo, entonces en el http, va a ir a login o register...
        const endpoint = isRegistrering ? 'register' : 'login';
        const userData = { email, password }; //Preparamos los Datos basicos
        //si es registro, le agrego el username
        if (isRegistrering) {
            userData.username = username; // <-- esto agrega el username del User table
        }

        try {
            const res = await axios.post(`${API_URL}/api/${endpoint}`, userData);

            if (isRegistrering) {
                // REGISTRO EXITOSO --> mostramos mensaje verde y volvemos al modo login
                setSuccessMsg('Account created! You can now log in.');
                setIsRegistering(false);
            } else {
                // Guardamos el token en el navegador para que no se cierre la sesion al refrescar
                localStorage.setItem('token', res.data.token);
                // Avisamos a la App que ya entramos
                onLoginSuccess(res.data.user);
            }
        } catch (error) {
            // ERROR --> en lugar de alert(), lo mostramos en pantalla en rojo
            setErrorMsg(error.response?.data?.error || "Something went wrong. Try again.");
        } finally {
            setIsLoading(false); // <-- siempre desbloqueamos el boton al terminar, haya error o no
        }
    };

    // LOGIN WRAPPER --> usamos la clase del App.css para que en celular tenga menos padding
    return (
        <div className="login-wrapper">
            {/* TITULO DINAMICO SEGUN SI ESTA INICIANDO O REGISTRANDOSE */}
            <h2>{isRegistrering ? 'CREATE ACCOUNT' : 'LOGIN'}</h2>

            {!isRegistrering && (
                <p style={{ fontSize: '13px', color: '#888', marginBottom: '10px', background: '#f5f5f5', padding: '8px 12px', borderRadius: '6px' }}>
                    Demo: <strong>usertest@demo.com</strong> / <strong>123</strong>
                </p>
            )}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: '300px', margin: '0 auto' }}>
                {/* CAMPO DE USERNAME SOLO SI SE ESTA REGISTRANDO */}
                {isRegistrering && (
                    <input type='text' placeholder='Username' onChange={(e) => setUsername(e.target.value)} required />
                )}
                {/* formulario si esta iniciando, pero si se esta registrando voy a ver los 3 inputs */}
                <input type="email" placeholder="Email" onChange={(e) => setEmail(e.target.value)} required />
                <input type="password" placeholder="Password" onChange={(e) => setPassword(e.target.value)} required />

                {/* EL BOTON ES DINAMICO: se deshabilita mientras carga para evitar doble click */}
                <button type="submit" disabled={isLoading}>
                    {isLoading ? 'Loading...' : (isRegistrering ? 'Register' : 'Login')}
                </button>
            </form>

            {/* 2. MENSAJES DE FEEDBACK --> aparecen debajo del form, sin popup */}
            {errorMsg && (
                <p style={{ color: '#ff4444', marginTop: '15px', fontWeight: 'bold' }}>
                    ❌ {errorMsg}
                </p>
            )}
            {successMsg && (
                <p style={{ color: '#00cc66', marginTop: '15px', fontWeight: 'bold' }}>
                    ✅ {successMsg}
                </p>
            )}

            {/* BOTON PARA CAMBIAR EL MODO A REGISTRO */}
            <button
                onClick={() => {
                    setIsRegistering(!isRegistrering);
                    // Limpiamos mensajes al cambiar de modo para que no queden colgados
                    setErrorMsg('');
                    setSuccessMsg('');
                }}
                style={{ marginTop: '20px', background: 'none', border: 'none', color: 'blue', cursor: 'pointer' }}
            >
                {isRegistrering ? "Already have an account? Login" : "Don't have an account? Create one"}
            </button>
        </div>
    );
}
