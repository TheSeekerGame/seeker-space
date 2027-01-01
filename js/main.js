import { Page } from './ui/page.js';

const page = new Page(document.getElementById('app'));
window.playfield = page;
page.open();
