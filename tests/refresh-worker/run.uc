// SPDX-License-Identifier: MIT
// Run the shipped worker in one VM. A fresh process per scan would hide
// leaked ubus connections because the OS closes them at process exit.
import * as fs from 'fs';

const root = fs.mkdtemp('/tmp/airbridge-refresh.XXXXXX');
assert(root, 'cannot create worker sandbox');
const state = root + '/var/lib/airconnect-manager';
const plugin = fs.dirname(sourcepath()) +
	'/../../packages/airconnect-manager/files/usr/share/rpcd/ucode/airconnect-manager';
global.getenv = name => name == 'AIRCONNECT_MANAGER_ROOT' ? root : null;
global.ARGV = [ 'refresh-worker', 'br-lan' ];

let attempts = 0, closed = 0, open = 0, scans = 0;
modules.ubus = {
	connect: function() {
		attempts++;
		if (attempts == 3) return null;
		open++;
		return {
			call: function() {
				// Fail address lookup on the second pass, after connecting.
				if (attempts == 2) return null;
				return { 'ipv4-address': [ { address: '192.0.2.1' } ] };
			},
			disconnect: function() { open--; closed++; }
		};
	}
};

// Simulate a scan with no replies, without sending any multicast packets.
modules.socket = {
	create: function() {
		scans++;
		return {
			setopt: () => true, bind: () => true,
			send: data => length(data), close: () => true
		};
	},
	poll: () => []
};

let rounds = 0;
global.sleep = function(ms) {
	if (ms == 15000) return;
	rounds++;
	assert(attempts == rounds, 'each round must reconnect');
	assert(open == 0, 'ubus connection left open after round ' + rounds);
	assert(closed == (rounds < 3 ? rounds : rounds - 1), 'disconnect once per connection');
	if (rounds == 4) {
		assert(scans == 2, 'worker must resume scanning after ubus recovers');
		die('worker test complete');
	}
};

let failure;
try {
	loadfile(plugin)();
	die('worker exited before completing the test');
}
catch (err) {
	if (err.message != 'worker test complete') failure = err;
}
fs.unlink(state + '/broadcast.json');
for (let dir in [ state, root + '/var/lib', root + '/var', root ])
	fs.rmdir(dir);
if (failure) die(failure.message);
print('mDNS refresh worker: 4 rounds, no retained ubus connections\n');
