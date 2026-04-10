import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'

/**
 * Locate the root element for the Svelte application.
 * Using a standard null check to satisfy JavaScript strictness.
 */
const targetElement = document.getElementById('app');

if (!targetElement) {
  throw new Error("Initialization Failed: Target element #app not found in the DOM.");
}

const app = mount(App, {
  target: targetElement,
})

export default app