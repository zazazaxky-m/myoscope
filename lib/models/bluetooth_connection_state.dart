/// Connection state of the stethoscope, as shown to the user.
enum BluetoothConnectionState {
  disconnected,
  bluetoothDisabled,
  permissionRequired,
  scanning,
  connecting,
  connected,
  connectionFailed,
}

/// Whether the phone's Bluetooth stack can be used right now.
enum BluetoothAvailability {
  ready,
  disabled,
  permissionRequired,
  unsupported,
}

/// State of live playback through the phone's speaker.
enum PlaybackStatus { inactive, playing, muted, failed }
