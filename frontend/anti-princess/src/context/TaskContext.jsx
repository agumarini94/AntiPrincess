import React, { createContext, useState } from "react";
import axios from 'axios';
import API_URL from '../config';

export const TaskContext = createContext();

export const TaskProvider = ({ children }) => {
    const [tasks, setTasks] = useState([]);

    const getTasks = async (userId) => {
        if (!userId) return;
        try {
            const response = await axios.get(`${API_URL}/api/tasks/${userId}`);
            setTasks(response.data);
        } catch (error) {
            console.error("Error cargando tareas:", error);
        }
    };

    const addTask = async (text, userId) => {
        try {
            const response = await axios.post(`${API_URL}/api/tasks`, {
                text,
                completed: false,
                userId
            });
            setTasks(prev => [...prev, response.data]);
        } catch (error) {
            console.error("Error al guardar tarea:", error);
        }
    };

    return (
        <TaskContext.Provider value={{ tasks, addTask, getTasks }}>
            {children}
        </TaskContext.Provider>
    );
};
