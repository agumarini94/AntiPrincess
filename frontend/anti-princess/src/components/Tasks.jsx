import React, { useState, useEffect } from 'react';
import axios from 'axios';
import API_URL from '../config';

export default function Tasks({ user }) {
    // 1. ESTADOS PRINCIPALES
    const [tasks, setTasks] = useState([]);
    const [inputValue, setInputValue] = useState('');

    // ESTADOS DE FEEDBACK --> para mostrar que esta pasando sin usar alert()
    const [isLoadingTasks, setIsLoadingTasks] = useState(true); // <-- true mientras carga la lista inicial
    const [isSaving, setIsSaving] = useState(false);            // <-- true mientras guarda una tarea nueva
    const [deletingId, setDeletingId] = useState(null);         // <-- guarda el id de la tarea que se esta borrando
    const [errorMsg, setErrorMsg] = useState('');               // <-- mensaje de error si algo falla
    const [successMsg, setSuccessMsg] = useState('');           // <-- mensaje de exito al guardar

    // IMPORTANTE: Si no hay usuario, mostramos un mensaje simple para que el ErrorBoundary no explote
    if (!user) {
        return <div style={{ color: 'white' }}>Loading user data...</div>;
    }

    // 2. CARGAR TAREAS AL ENTRAR (las del usuario + las globales)
    useEffect(() => {
        const fetchTasks = async () => {
            setIsLoadingTasks(true); // <-- activamos el loading antes de pedir
            try {
                // Pedimos las tareas usando el ID del usuario logueado
                const res = await axios.get(`${API_URL}/api/tasks/${user.id}`);
                setTasks(res.data);
            } catch (error) {
                setErrorMsg("Could not load tasks. Try refreshing the page.");
                console.error("Error al obtener tareas", error);
            } finally {
                setIsLoadingTasks(false); // <-- siempre apagamos el loading al terminar
            }
        };

        fetchTasks();
    }, [user.id]); // Solo se ejecuta cuando el ID del usuario cambia

    // Captura lo que escribes en el input
    const handleAddingTask = (event) => {
        setInputValue(event.target.value);
    };

    // 3. ENVIAR TAREA NUEVA A LA BD
    const handleAddTask = async () => {
        if (inputValue.trim() === '') return; // <-- no enviamos si el input esta vacio

        // Limpiamos mensajes anteriores antes de intentar
        setErrorMsg('');
        setSuccessMsg('');
        setIsSaving(true); // <-- bloqueamos el boton mientras guarda

        try {
            const res = await axios.post(`${API_URL}/api/tasks`, {
                text: inputValue,
                completed: false,
                userId: user.id
            });

            // Agregamos la nueva tarea a la lista local sin recargar todo
            setTasks([...tasks, res.data]);
            setInputValue('');
            setSuccessMsg('Task added!'); // <-- le avisamos que salio bien
            // Limpiamos el mensaje de exito despues de 2 segundos para que no quede colgado
            setTimeout(() => setSuccessMsg(''), 2000);
        } catch (error) {
            setErrorMsg("Could not save the task. Try again.");
            console.error("Not possible to save the task", error);
        } finally {
            setIsSaving(false); // <-- siempre desbloqueamos el boton al terminar
        }
    };

    // 4. ELIMINAR TAREA --> solo funciona con tareas propias (las globales tienen 🌍 y no tienen boton)
    const handleDeleteTask = async (taskId) => {
        setDeletingId(taskId); // <-- marcamos cual se esta borrando para deshabilitar solo ese boton
        try {
            await axios.delete(`${API_URL}/api/tasks/${taskId}`, {
                data: { userId: user.id } // <-- axios.delete manda el body en 'data', no directamente
            });
            // Sacamos la tarea de la lista local sin recargar todo
            setTasks(tasks.filter(t => t.id !== taskId));
        } catch (error) {
            setErrorMsg("Could not delete the task. Try again.");
            console.error("Error al eliminar tarea", error);
        } finally {
            setDeletingId(null); // <-- limpiamos el id al terminar
        }
    };

    return (
        <div className="container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <h1>ADDING TASKS FOR ANTI-PRINC@SS</h1>

            <div style={{ marginBottom: '10px', display: 'flex', gap: '10px', width: '100%', maxWidth: '500px' }}>
                <input
                    type="text"
                    placeholder='Write a task'
                    style={{
                        padding: '12px',
                        borderRadius: '8px',
                        border: '1px solid #444',
                        background: '#1e1e1e',
                        color: 'white',
                        flex: 1, minWidth: 0
                    }}
                    value={inputValue}
                    onChange={handleAddingTask}
                />
                {/* BOTON DE GUARDAR --> se deshabilita mientras esta guardando para evitar doble click */}
                <button
                    onClick={handleAddTask}
                    disabled={isSaving}
                    style={{
                        padding: '10px 20px',
                        borderRadius: '8px',
                        cursor: isSaving ? 'not-allowed' : 'pointer',
                        fontWeight: 'bold',
                        opacity: isSaving ? 0.6 : 1
                    }}
                >
                    {isSaving ? 'Saving...' : 'Add New Task'}
                </button>
            </div>

            {/* MENSAJES DE FEEDBACK --> aparecen entre el input y la lista */}
            {errorMsg && (
                <p style={{ color: '#ff4444', marginBottom: '10px', fontWeight: 'bold' }}>❌ {errorMsg}</p>
            )}
            {successMsg && (
                <p style={{ color: '#00cc66', marginBottom: '10px', fontWeight: 'bold' }}>✅ {successMsg}</p>
            )}

            {/* 5. LISTA DE TAREAS --> muestra loading mientras carga, luego la lista */}
            <div className="menu-container" style={{ width: '100%', maxWidth: '500px' }}>
                {isLoadingTasks ? (
                    <p style={{ color: '#aaa', textAlign: 'center' }}>Loading tasks...</p>
                ) : tasks.length === 0 ? (
                    // Si no hay tareas todavia, le avisamos para que no piense que esta roto
                    <p style={{ color: '#aaa', textAlign: 'center' }}>No tasks yet. Add your first one above!</p>
                ) : (
                    tasks.map((task) => (
                        <div
                            key={task.id}
                            className="menu-button"
                            style={{
                                height: 'auto',
                                minHeight: '60px',
                                padding: '15px',
                                marginBottom: '10px',
                                cursor: 'default',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '10px'
                            }}
                        >
                            <span style={{ flex: 1 }}>{task.text}</span>

                            {/* Indicador de si es privada (del usuario) o global (de todos) */}
                            <span style={{ fontSize: '10px', opacity: 0.5 }}>
                                {task.user_id ? '🔒' : '🌍'}
                            </span>

                            {/* BOTON DELETE --> solo aparece en tareas propias (🔒), no en las globales (🌍) */}
                            {task.user_id && (
                                <button
                                    onClick={() => handleDeleteTask(task.id)}
                                    disabled={deletingId === task.id} // <-- deshabilita solo el que se esta borrando
                                    style={{
                                        background: 'transparent',
                                        border: '1px solid #ff4444',
                                        color: '#ff4444',
                                        borderRadius: '5px',
                                        padding: '4px 8px',
                                        cursor: deletingId === task.id ? 'not-allowed' : 'pointer',
                                        fontSize: '12px',
                                        opacity: deletingId === task.id ? 0.5 : 1
                                    }}
                                >
                                    {deletingId === task.id ? '...' : '✕'}
                                </button>
                            )}
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
