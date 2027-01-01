// A browser without a window, for what only a browser can draw.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PLACES = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];

// A page to ask things of: `run(code)` gives what the code does, `photo()` a JPEG of what
// is seen. `software` draws without a graphics card, as on GitHub.
export async function openPage(url, { width, height, software = false }) {
	const program = PLACES.find((p) => p && existsSync(p));
	if (!program) throw new Error('there is no Chrome here; say where it is in CHROME');
	const home = mkdtempSync(join(tmpdir(), 'space-'));
	const chrome = spawn(program, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${home}`, '--no-first-run', '--hide-scrollbars', '--mute-audio', `--window-size=${width},${height}`, ...(software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
	const over = new Promise((done) => chrome.once('exit', done));
	const close = async () => {
		chrome.kill();
		await over;
		rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
	};
	try {
		const port = await new Promise((done, fail) => {
			let said = '';
			chrome.once('error', fail);
			chrome.once('exit', () => fail(new Error(`Chrome did not start: ${said.slice(-600)}`)));
			chrome.stderr.on('data', (d) => {
				said += d;
				const m = /listening on ws:\/\/[^:]+:(\d+)\//.exec(said);
				if (m) done(m[1]);
			});
		});
		let page;
		while (!page) page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
		const ws = new WebSocket(page.webSocketDebuggerUrl);
		await new Promise((done, fail) => ((ws.onopen = done), (ws.onerror = () => fail(new Error('Chrome does not answer')))));
		const waiting = new Map();
		const errors = [];
		let last = 0;
		ws.onmessage = ({ data }) => {
			const { id, method, params, result, error } = JSON.parse(data);
			if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
			if (!waiting.has(id)) return;
			const [done, fail] = waiting.get(id);
			waiting.delete(id);
			error ? fail(new Error(error.message)) : done(result);
		};
		const send = (method, params = {}) => new Promise((done, fail) => (waiting.set(++last, [done, fail]), ws.send(JSON.stringify({ id: last, method, params }))));
		const run = async (expression) => {
			const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
			if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
			return result.value;
		};
		await send('Runtime.enable');
		await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
		await send('Page.navigate', { url });
		const photo = async (quality = 84) => Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality })).data, 'base64');
		return { run, photo, errors, close };
	} catch (error) {
		await close();
		throw error;
	}
}
