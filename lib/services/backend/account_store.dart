import 'dart:convert';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// The patient account this installation uses on the server.
///
/// There is no login screen: the credentials are random, created on the
/// phone after consent, and never shown, logged or shipped with the app.
@immutable
class DeviceAccount {
  const DeviceAccount({
    required this.email,
    required this.password,
    required this.displayName,
    this.registered = false,
  });

  factory DeviceAccount.generate({String name = ''}) {
    final random = Random.secure();
    String hex(int bytes) => [
          for (var i = 0; i < bytes; i++)
            random.nextInt(256).toRadixString(16).padLeft(2, '0')
        ].join();
    final id = hex(16);
    final trimmed = name.trim();
    return DeviceAccount(
      // ".invalid" is reserved, so this can never be someone's real mailbox.
      email: 'hp-$id@device.myoscope.invalid',
      password: hex(32),
      displayName: trimmed.isEmpty
          ? 'Pengguna HP ${id.substring(0, 6).toUpperCase()}'
          : trimmed,
    );
  }

  factory DeviceAccount.fromJson(Map<String, dynamic> json) => DeviceAccount(
        email: json['email'] as String,
        password: json['password'] as String,
        displayName: json['display_name'] as String,
        registered: json['registered'] as bool,
      );

  final String email;
  final String password;
  final String displayName;

  /// False until the server confirmed the registration.
  final bool registered;

  DeviceAccount asRegistered() => DeviceAccount(
        email: email,
        password: password,
        displayName: displayName,
        registered: true,
      );

  Map<String, dynamic> toJson() => {
        'email': email,
        'password': password,
        'display_name': displayName,
        'registered': registered,
      };
}

/// Holds the account. It only exists once the user has given consent.
abstract interface class AccountStore {
  Future<DeviceAccount?> read();
  Future<void> write(DeviceAccount account);
}

/// Android Keystore / iOS Keychain.
class SecureAccountStore implements AccountStore {
  const SecureAccountStore();

  static const _storage = FlutterSecureStorage();
  static const _key = 'device_account_v1';

  @override
  Future<DeviceAccount?> read() async {
    final raw = await _storage.read(key: _key);
    if (raw == null) return null;
    return DeviceAccount.fromJson(jsonDecode(raw) as Map<String, dynamic>);
  }

  @override
  Future<void> write(DeviceAccount account) =>
      _storage.write(key: _key, value: jsonEncode(account.toJson()));
}
