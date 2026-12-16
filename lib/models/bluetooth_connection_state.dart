/// Connection state of the heart sound device, as shown to the user.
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
}
