import React from 'react';
import ReactDOM from 'react-dom/client';
import '../index.css';
import { setUpPage } from '../ui/pageSetup';
import { JourneyApp } from './JourneyApp';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <JourneyApp />
  </React.StrictMode>,
);

setUpPage();
