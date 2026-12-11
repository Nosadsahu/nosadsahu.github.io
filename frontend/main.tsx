import {createRoot} from 'react-dom/client';
import {useEffect, useState} from 'react';
import Home from './app/page';
import Demo from './app/demo/page';
import './app/globals.css';

function Explorer() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    function navigate() {
      setHash(window.location.hash);
      if (['#demo', '#dashboard'].includes(window.location.hash)) window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  return hash === '#demo' ? <Demo/> : <Home/>;
}

function jumpWhenReady(target: string) {
  if (!['vertex-evidence', 'research', 'ai-ml'].includes(target)) return;
  const scroll = () => {
    const section = document.getElementById(target);
    if (section) section.scrollIntoView({block: 'start'});
    return Boolean(section);
  };
  if (scroll()) return;
  const observer = new MutationObserver(() => { if (scroll()) observer.disconnect(); });
  observer.observe(document.getElementById('root')!, {childList: true, subtree: true});
}

const root = createRoot(document.getElementById('root')!);
root.render(<Explorer/>);
let initialized = false;
window.addEventListener('message', event => {
  if (event.source !== window.parent || event.data?.type !== 'streamlit:render') return;
  if (!initialized) {
    initialized = true;
    let section = event.data.args?.section || '';
    try { section ||= window.parent.location.hash.slice(1); } catch { /* Query links also work across origins. */ }
    jumpWhenReady(section);
  }
  window.parent.postMessage({isStreamlitMessage: true, type: 'streamlit:setFrameHeight', height: 800}, '*');
});
window.parent.postMessage({isStreamlitMessage: true, type: 'streamlit:componentReady', apiVersion: 1}, '*');
