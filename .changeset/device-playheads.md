---
"@semio/timeline-editor": minor
---

`useDevicePlayheadsStore` holds the playheads of devices that play the shared player's animation at a time of their own (`DevicePlayhead`: an id, a name, a colour and a stamp in milliseconds). The timeline, tracks and minimap draw each as a line in the device's colour, under the timeline's own playhead, and the sheet names them in a legend. The host decides which devices have one with `updateDevicePlayheads`, which it may call on every frame: a change of stamps moves the lines without rendering a component. There are none by default, and a sheet whose store has a player of its own draws none.
