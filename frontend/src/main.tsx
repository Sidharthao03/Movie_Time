import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './style.css';
import './moviepal.css';
import './features/catalog/catalog.css';
import './features/playback/playback.css';
import '@fontsource-variable/dm-sans/index.css';
import '@fontsource-variable/manrope/index.css';
import './features/cinema/navigation.css';
import './features/cinema/spotlight.css';
import './features/cinema/cinema.css';
import './features/cinema/pages.css';

const LicensedFilmPage = React.lazy(()=>import('./features/playback/LicensedFilmPage'));
createRoot(document.getElementById('root')!).render(<React.StrictMode><BrowserRouter>{/^\/watch-online\/?$/.test(window.location.pathname) ? <React.Suspense fallback={<p role="status">Opening cinema...</p>}><LicensedFilmPage /></React.Suspense> : <App />}</BrowserRouter></React.StrictMode>);
