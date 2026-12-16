import 'package:flutter/painting.dart';

/// Colour tokens. 60% neutral background, 30% white surfaces and navy text,
/// 10% medical blue accent. Status colours are used only for real states.
abstract final class AppColors {
  static const Color background = Color(0xFFF6F8FB);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color border = Color(0xFFE2E8F0);
  static const Color shadow = Color(0x0F1565C0);

  static const Color textPrimary = Color(0xFF0F1B2D);
  static const Color textSecondary = Color(0xFF5B6B7F);

  static const Color primary = Color(0xFF1565C0);
  static const Color primaryTint = Color(0xFFE8F0FB);

  static const Color success = Color(0xFF167A4C);
  static const Color successTint = Color(0xFFE6F4EC);

  static const Color pending = Color(0xFF9A5B00);
  static const Color pendingTint = Color(0xFFFDF3E2);

  static const Color error = Color(0xFFC62828);
  static const Color errorTint = Color(0xFFFCEBEB);

  static const Color neutral = Color(0xFF5B6B7F);
  static const Color neutralTint = Color(0xFFEEF2F6);
}
