# Running in linux server

PM2 can run Arcane. I tried it with PM2 7.1.4: start, restart, reload, stop and recovery from a killed main process all worked, logs from the workers showed up in `pm2 logs`, and stopping left no processes behind.

Save this as `ecosystem.config.cjs` in `arcane/server/`, and change the Ophir path and database URL to yours:

```js
module.exports = {
  apps: [{
    name: 'arcane',
    cwd: __dirname,
    script: 'src/app.oph',
    interpreter: '/absolute/path/to/ophir/bin/ophir',
    instances: 1,
    exec_mode: 'fork',
    kill_timeout: 8000,
    env: {
      DATABASE_URL: 'mariadb://arcane:PASSWORD@127.0.0.1:3306/arcane',
      PORT: '3000',
      WORKERS: '2',          // roughly your CPU core count
      STATIC_DIR: '../web/dist',
      SECURE_COOKIE: 'true', // needs HTTPS in front
    },
  }],
}
```

Then run `pm2 start ecosystem.config.cjs`. To bring it back after a reboot, run `pm2 startup`, follow what it prints, then `pm2 save`. I didn't test the reboot step.

- **Don't use `-i` or `instances` above 1.** PM2's cluster mode is only for Node. With `-i 2` it started two complete copies of Arcane that shared the port, and my "address already in use" check didn't catch it because both started at once. Set the process count with `WORKERS` instead.
- **`pm2 reload` isn't zero-downtime here.** In fork mode it behaves like a restart, so expect a brief interruption.
- **PM2's memory and CPU figures are too low.** They appear to cover only the main process, not the workers, so don't rely on `max_memory_restart`.