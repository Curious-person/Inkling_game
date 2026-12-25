import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './global.css';

// No StrictMode: it mounts every screen twice in development, and the GSAP and three.js engines start on mount
createRoot(document.getElementById('root')).render(<App />);
