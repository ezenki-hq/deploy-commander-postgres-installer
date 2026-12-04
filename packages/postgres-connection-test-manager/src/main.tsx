import { createRoot } from 'react-dom/client';
import '@ezenki/deploy-commander-manager-sdk-react/styles.css';
import App from './App.js';

createRoot(document.getElementById('root')!).render(<App embedded={window.parent !== window} />);
