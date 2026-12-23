<p align="center">
  <img src="icon.png" alt="Nginx Proxy Manager Control" width="112" />
</p>

<h1 align="center">Nginx Proxy Manager Control</h1>

<p align="center">
  Your proxy hosts, switched on and off from Home Assistant.
</p>

<p align="center">
  <a href="#installation"><img src="https://img.shields.io/badge/Home%20Assistant-App%20(add--on)-41BDF5?style=flat-square" alt="Home Assistant app (add-on)" /></a>
  <a href="#home-assistant-entities"><img src="https://img.shields.io/badge/MQTT-Discovery-660066?style=flat-square" alt="MQTT discovery" /></a>
  <img src="https://img.shields.io/badge/Arch-amd64%20%7C%20aarch64-34D399?style=flat-square" alt="Supports amd64 and aarch64" />
  <a href="https://github.com/astritzeqiri/npm-control/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/astritzeqiri/npm-control/ci.yml?branch=master&style=flat-square&label=CI" alt="CI status" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT license" /></a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#home-assistant-entities">Entities</a> ·
  <a href="DOCS.md">Configuration</a>
</p>

Manage your **Nginx Proxy Manager** hosts from the Home Assistant sidebar. Take a service offline when you don't need it, bring it back with one tap, or add a new host without opening another admin page. Turn on MQTT and every host becomes a **Home Assistant switch** for your dashboards and automations.

**Nginx Proxy Manager keeps running your proxy. Home Assistant gets the switches.** The app connects to the Nginx Proxy Manager you already have.

## Features

- **All your hosts in one list** — domains, destination and status, with search and a status filter.
- **One-tap on and off** — enable or disable any proxy host.
- **Disable all** — close everything at once, while your Home Assistant and local domains can [stay protected](DOCS.md#protected-hosts).
- **Create and duplicate** — add a host with its SSL, HTTP/2, HSTS and WebSocket options, or start from a copy of an existing one.
- **Certificates matched for you** — the SSL tab picks the certificate that fits your domain, wildcards included.
- **Home Assistant switches** — one per host through MQTT discovery, with an icon that suits the service.
- **Private by default** — the page opens only through Home Assistant, with no extra port. MQTT is off until you turn it on.

## Screenshots

<p align="center">
  <img src="screenshots/hosts.webp" alt="List of proxy hosts with their domains, destinations and status, and buttons to disable, enable and duplicate them" width="100%" />
  <br />
  <sub><b>Proxy hosts</b>: search, filter, switch and duplicate.</sub>
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="screenshots/new-proxy.webp" alt="Dialog for creating a proxy host, with domain, scheme, forward host, port and option fields" />
      <br />
      <sub><b>New proxy host</b>: from scratch or from a duplicate.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="screenshots/disable-all.webp" alt="Disable all dialog with separate checkboxes for the Home Assistant and local domains" />
      <br />
      <sub><b>Disable all</b>: protected domains stay on unless you tick them.</sub>
    </td>
  </tr>
</table>

<sub>The screenshots show sample data.</sub>

## Installation

You'll need:

- **Home Assistant with app (add-on) support**, such as Home Assistant OS, on `amd64` or `aarch64`.
- **Nginx Proxy Manager**, reachable from Home Assistant, and an account that can manage proxy hosts.
- **An MQTT broker** and the Home Assistant MQTT integration, only if you want switches.

### 1. Add the repository

[![Add the repository to Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fastritzeqiri%2Fnpm-control)

<details>
<summary>Add the repository manually</summary>

1. Go to **Settings → Apps** (called **Add-ons** in older versions) and open the store.
2. Open the **⋮** menu and select **Repositories**.
3. Add `https://github.com/astritzeqiri/npm-control`.

</details>

### 2. Install and connect

1. Install **Nginx Proxy Manager Control** from the store.
2. On the **Configuration** tab, enter the address and your sign-in details:

   ```yaml
   npm_base_url: http://npm.local:81
   main_domain: example.com
   auth:
     mode: password
     identity: admin@example.com
     secret: your-password
   ```

3. Start the app and select **Open Web UI**.

[DOCS.md](DOCS.md) covers every option, including MQTT.

## Home Assistant entities

Turn on MQTT in the configuration and restart the app. Every proxy host appears as a switch on one **Nginx Proxy Manager** device, such as `switch.nginx_proxy_manager_npm_jellyfin_example_com`.

For example, to take a service offline every night:

```yaml
automation:
  - alias: Close Jellyfin at night
    triggers:
      - trigger: time
        at: "00:00:00"
    actions:
      - action: switch.turn_off
        target:
          entity_id: switch.nginx_proxy_manager_npm_jellyfin_example_com
```

## Good to know

- **Changes made elsewhere are not picked up right away.** If you switch a host in Nginx Proxy Manager itself, its Home Assistant switch updates when the app restarts.
- **Deleted hosts leave their switch behind.** Remove it from the MQTT integration in Home Assistant.
- **Don't lock yourself out.** If you reach Home Assistant through one of these hosts, disabling it cuts that connection.

## Security

With MQTT on, anyone who can publish to your broker's command topics can switch your proxy hosts, so restrict access to it. See [security in DOCS.md](DOCS.md#security), and [SECURITY.md](SECURITY.md) to report a vulnerability.

## Development

Requires Node.js 24.

```sh
cd app
npm ci
npm test
npm run build
```

See the [changelog](CHANGELOG.md) for what's new, or the [project page](https://astrit.dev/npm-control/).

## License

[MIT](LICENSE). This is an unofficial community project, not affiliated with Nginx Proxy Manager or Home Assistant.
