# Use it on your phone

Market Screener runs on your own computer. To use it from your phone, you reach that computer over [Tailscale](https://tailscale.com), a private network between your own devices, and add the app to the phone's home screen. Phone and computer then work on the same lists.

## Why only Tailscale

The app has no login. Anyone who can reach the server can read and replace your lists, notes and imported figures. So:

- The server listens on `127.0.0.1` only (this computer). Leave `HOST` in `.env` unset; `0.0.0.0` would expose it to everyone on your network.
- **Tailscale Serve** passes requests from your own devices on your tailnet to that local address, over HTTPS with a real certificate. Nothing is opened on your router or your local network, and only devices signed in to your tailnet get through.
- Do **not** use Tailscale **Funnel**. Funnel publishes the app on the public internet, where it would be open to anyone who finds the address.

## What you need

- The computer that runs Market Screener must be **on and awake**, with Tailscale running. When it isn't, the phone can't use the app; see [When the computer can't be reached](#when-the-computer-cant-be-reached).
- Tailscale on the phone, signed in to the same tailnet.
- HTTPS certificates enabled for your tailnet (Tailscale's admin console, *DNS*: MagicDNS and HTTPS Certificates).

## 1. Keep the server running

So the app is up without a terminal window, run it as a systemd user service. [`market-screener.service.example`](market-screener.service.example) has the unit and the commands. It runs the server on port 8787; unlike `./start.sh`, it fails when the port is taken instead of moving to another, because Tailscale Serve points at that one port.

Check it from the computer:

```bash
systemctl --user status market-screener
curl -s http://127.0.0.1:8787/api/health     # {"app":"market-screener",...}
```

## 2. Serve it on your tailnet

Pick an HTTPS port that `tailscale serve status` does not already list, then:

```bash
tailscale serve status                                   # what is already served, and on which port
tailscale serve --bg --https=<port> 127.0.0.1:8787       # add Market Screener
tailscale serve status                                   # it should say (tailnet only)
```

Use `127.0.0.1`, not `localhost`: on many Linux machines `localhost` resolves to `::1` (IPv6) first, where the server does not listen.

Give each app its **own HTTPS port** rather than its own path (`https://<machine>.<tailnet>.ts.net/screener`). The app is built for `/`: its files and its API (`/api/…`) are requested from the root, so under a sub-path they would hit whatever app is served at `/`.

To switch it off again:

```bash
tailscale serve --https=<port> off                        # removes only this mapping
systemctl --user disable --now market-screener            # stops the server
```

Avoid `tailscale serve reset`: it removes every mapping on the machine, including other apps'.

## 3. On the phone

1. Open `https://<machine>.<tailnet>.ts.net:<port>` in Chrome (Android) or Safari (iPhone).
2. Add it to the home screen: Chrome's menu, *Add to home screen* or *Install app*; Safari's share button, *Add to Home Screen*. It opens full screen, like an app.

## When the computer can't be reached

What the phone shows depends on how far it gets:

- **The page can't load** (the computer is asleep or off, the server isn't running, or the phone isn't on Tailscale). If the server isn't running but the computer is on, Tailscale Serve answers *502* with an empty page. If the computer can't be reached at all, there is no answer. Once the app has been opened in that browser, its service worker steps in in both cases and shows a small page, *Can't reach your Market Screener*, with a *Retry* button. *Retry* loads the app again once the computer answers. The first time, before the service worker is installed (or after the browser's site data has been cleared), the phone shows the browser's own error page or a blank one instead.
- **The page loads but your lists don't** (the server answers but `/api/store` fails, for example when `data/store.json` can't be read). The app shows its own *Can't reach your Market Screener* screen, with the error and a *Retry* button. It shows nothing to edit and saves nothing, so a stale copy can't be saved on top of your lists.
- **The app is already open when the computer goes away** (it falls asleep, the phone loses Tailscale). The lists and figures on screen stay as they were last loaded; the time under the table says when that was. A change you make shows *Could not save to your Market Screener* and is kept on screen. It is sent when you come back to the app and the computer answers, unless another device has saved since (then you get that device's lists, see below).

The service worker stores one file, that small offline page. It never stores the app's own files, prices, scores, lists or anything from `/api`, so what the app shows always comes from the computer, or it says it can't reach it.

## Phone and computer share one store

There is one copy of your lists: `data/store.json` on the computer. Phone and computer both read and save that file; neither keeps a separate set.

Every save says which version of the lists it was based on (a revision number, `rev`). If the other device has saved since, the server refuses the save and sends its version instead. The app then shows those lists and says **"Updated on another device, reloaded"**. The change you just made on this device was not saved: look at the lists and make it again if it is still needed. Nothing the other device saved is lost.

When you come back to the app (switch to it, unlock the phone), it fetches the lists again if nothing is waiting to be saved, so you usually see the other device's changes before you edit.

Before every save the server keeps a copy of the previous file in `data/backups/` (at most one per ten minutes, the newest 20). Before *Restore from backup…* it always makes one. The same menu takes these copies back.
