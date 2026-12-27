import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { BrowserRouter } from 'react-router-dom'
import { TaskProvider } from './context/TaskContext.jsx'
import { ThemeProvider } from './context/ThemeContext.jsx'

import axios from 'axios'

// Manda el token de login en CADA pedido al backend
axios.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// Si el token venció (o es inválido), volvemos al login
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    const isLogin = error.config?.url?.includes('/api/login')
    if (error.response?.status === 401 && !isLogin) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      window.location.href = '/'
    }
    return Promise.reject(error)
  }
)

//Agrego un router para poder navegar en las pestanas segun su enlace. 
createRoot(document.getElementById('root')).render(
  <ThemeProvider>
    <TaskProvider>
      <BrowserRouter> 
        <App />
      </BrowserRouter>
      </TaskProvider>
  </ThemeProvider>,
)
