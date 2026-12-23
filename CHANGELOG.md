# Changelog

## 0.3.1

- Republish the project with a clean history. The app itself is unchanged from
  0.3.0.

## 0.3.0

**Breaking:** the web page now opens only through Home Assistant. If you mapped
port 8080 to open it directly, use the sidebar or **Open Web UI** instead.

- Refuse requests that do not come through Home Assistant Ingress, and remove
  the optional direct port and an unused diagnostic endpoint.
- Keep sign-in details and access tokens out of the logs, and mask the password
  and token fields in the configuration.
- Show the real state and an error when a host cannot be switched, instead of
  showing the change as successful.
- Mark the Home Assistant switches as unavailable when the app stops.
- Ignore retained and malformed MQTT commands.
- Move to Node.js 24, Express 5 and React 19, and update all dependencies.
- Add an icon, documentation, tests and an MIT license.

## 0.2.12

- Fix the link to the app settings in the update banner.
