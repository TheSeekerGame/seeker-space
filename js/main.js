import { Page } from './ui/page.js';

const page = new Page(document.getElementById('app'));
window.space = page;
page.open();
