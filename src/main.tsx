import '@blueheartsworkshop/color-picker-react/styles.css';
import '@blueheartsworkshop/react-promise-modal/styles.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
