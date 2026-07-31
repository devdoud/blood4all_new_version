import 'package:flutter/material.dart';
import 'app_colors.dart';

/// États métier (disponible / à surveiller / critique) — distincts de la
/// couleur de marque `primary` par construction (plan §7.3, dataviz guidance).
/// Accès : `Theme.of(context).extension<AppSemanticColors>()!`.
@immutable
class AppSemanticColors extends ThemeExtension<AppSemanticColors> {
  const AppSemanticColors({
    required this.success,
    required this.onSuccess,
    required this.warning,
    required this.onWarning,
    required this.critical,
    required this.onCritical,
  });

  final Color success;
  final Color onSuccess;
  final Color warning;
  final Color onWarning;
  final Color critical;
  final Color onCritical;

  static const light = AppSemanticColors(
    success: AppColors.success,
    onSuccess: Colors.white,
    warning: AppColors.warning,
    onWarning: Colors.white,
    critical: AppColors.critical,
    onCritical: Colors.white,
  );

  static const dark = AppSemanticColors(
    success: Color(0xFF66BB6A),
    onSuccess: Color(0xFF0B2B0D),
    warning: Color(0xFFFFB74D),
    onWarning: Color(0xFF3A2400),
    critical: Color(0xFFEF5350),
    onCritical: Color(0xFF3B0A0A),
  );

  @override
  AppSemanticColors copyWith({
    Color? success,
    Color? onSuccess,
    Color? warning,
    Color? onWarning,
    Color? critical,
    Color? onCritical,
  }) {
    return AppSemanticColors(
      success: success ?? this.success,
      onSuccess: onSuccess ?? this.onSuccess,
      warning: warning ?? this.warning,
      onWarning: onWarning ?? this.onWarning,
      critical: critical ?? this.critical,
      onCritical: onCritical ?? this.onCritical,
    );
  }

  @override
  AppSemanticColors lerp(ThemeExtension<AppSemanticColors>? other, double t) {
    if (other is! AppSemanticColors) return this;
    return AppSemanticColors(
      success: Color.lerp(success, other.success, t)!,
      onSuccess: Color.lerp(onSuccess, other.onSuccess, t)!,
      warning: Color.lerp(warning, other.warning, t)!,
      onWarning: Color.lerp(onWarning, other.onWarning, t)!,
      critical: Color.lerp(critical, other.critical, t)!,
      onCritical: Color.lerp(onCritical, other.onCritical, t)!,
    );
  }
}
