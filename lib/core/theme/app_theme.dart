import 'package:material_ui/material_ui.dart';

import 'app_colors.dart';

/// 8-point spacing grid (4 allowed for tight pairs).
abstract final class AppSpacing {
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 24;
  static const double xxl = 32;
}

abstract final class AppRadius {
  static const double card = 16;
  static const double button = 12;
  static const double pill = 999;
}

/// Four type sizes, two weights, one (platform) font family.
abstract final class AppType {
  static const double title = 22;
  static const double heading = 17;
  static const double body = 15;
  static const double caption = 13;

  static const FontWeight regular = FontWeight.w400;
  static const FontWeight strong = FontWeight.w600;
}

/// Minimum touch target, in logical points.
const double kMinTouchTarget = 44;

abstract final class AppTheme {
  static ThemeData light() {
    final scheme = ColorScheme.fromSeed(
      seedColor: AppColors.primary,
    ).copyWith(
      primary: AppColors.primary,
      onPrimary: AppColors.surface,
      surface: AppColors.surface,
      onSurface: AppColors.textPrimary,
      error: AppColors.error,
    );

    const textTheme = TextTheme(
      titleLarge: TextStyle(
        fontSize: AppType.title,
        fontWeight: AppType.strong,
        color: AppColors.textPrimary,
      ),
      titleMedium: TextStyle(
        fontSize: AppType.heading,
        fontWeight: AppType.strong,
        color: AppColors.textPrimary,
      ),
      bodyLarge: TextStyle(
        fontSize: AppType.body,
        fontWeight: AppType.regular,
        color: AppColors.textPrimary,
      ),
      bodyMedium: TextStyle(
        fontSize: AppType.body,
        fontWeight: AppType.regular,
        color: AppColors.textSecondary,
      ),
      bodySmall: TextStyle(
        fontSize: AppType.caption,
        fontWeight: AppType.regular,
        color: AppColors.textSecondary,
      ),
      labelLarge: TextStyle(
        fontSize: AppType.body,
        fontWeight: AppType.strong,
      ),
      labelMedium: TextStyle(
        fontSize: AppType.caption,
        fontWeight: AppType.strong,
      ),
    );

    final buttonShape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(AppRadius.button),
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: AppColors.background,
      textTheme: textTheme,
      appBarTheme: const AppBarTheme(
        backgroundColor: AppColors.background,
        foregroundColor: AppColors.textPrimary,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: TextStyle(
          fontSize: AppType.title,
          fontWeight: AppType.strong,
          color: AppColors.textPrimary,
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size.fromHeight(52),
          shape: buttonShape,
          textStyle: textTheme.labelLarge,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(kMinTouchTarget, kMinTouchTarget),
          shape: buttonShape,
          foregroundColor: AppColors.textPrimary,
          side: const BorderSide(color: AppColors.border),
          textStyle: textTheme.labelLarge,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          minimumSize: const Size(kMinTouchTarget, kMinTouchTarget),
          shape: buttonShape,
          textStyle: textTheme.labelLarge,
        ),
      ),
      dividerTheme: const DividerThemeData(
        color: AppColors.border,
        thickness: 1,
        space: 1,
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: AppColors.surface,
        showDragHandle: true,
      ),
    );
  }
}
