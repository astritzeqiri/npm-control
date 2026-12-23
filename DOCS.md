# Configuration

Open the app's **Configuration** tab, save your settings and restart the app.

```yaml
npm_base_url: http://npm.local:81
verify_ssl: true
main_domain: example.com
auth:
  mode: password
  identity: admin@example.com
  secret: your-password
  token: ""
mqtt:
  enabled: false
  url: mqtt://mqtt.local:1883
  username: ""
  password: ""
  discovery_prefix: homeassistant
  base_topic: npm_control
```

| Option | What it does |
| --- | --- |
| `npm_base_url` | Address of the Nginx Proxy Manager admin page, usually on port 81 |
| `verify_ssl` | Checks the certificate when the address uses HTTPS. Keep it on unless you use a self-signed certificate |
| `main_domain` | Your main domain, used to protect hosts from **Disable all** (see below) |
| `auth.mode` | `password` or `token` |
| `auth.identity`, `auth.secret` | Your Nginx Proxy Manager email and password, for `password` mode |
| `auth.token` | An access token, for `token` mode. Tokens expire and are not renewed, so `password` mode is easier to keep running |
| `mqtt.enabled` | Creates a Home Assistant switch for every proxy host |
| `mqtt.url` | Your broker. Use `mqtts://` for an encrypted connection |
| `mqtt.username`, `mqtt.password` | Broker sign-in, if it needs one |
| `mqtt.discovery_prefix` | Home Assistant's MQTT discovery prefix, normally `homeassistant` |
| `mqtt.base_topic` | Topic for states and commands |

## Protected hosts

**Disable all** leaves these hosts on unless you tick their box in the dialog. With `main_domain: example.com`:

- `ha.out.example.com`, meant for reaching Home Assistant from outside.
- `lan.example.com` and anything ending in `.lan.example.com`, meant for local services.

Hosts with other names are not protected. If you reach Home Assistant through another domain, **Disable all** can cut off that connection.

## Security

The app is accessible only through Home Assistant. Do not publish its port.

With MQTT on, anyone who can publish to `npm_control/switch/+/set` can switch your proxy hosts. Restrict that topic on your broker, and do not send retained commands.
