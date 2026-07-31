import 'package:flutter/material.dart';

/// Échelle typographique (plan §7.3) : display 24 / title 20 / body 16 / caption 13.
/// Police système (Roboto/San Francisco selon la plateforme) — aucune police
/// embarquée tant qu'une identité visuelle propre n'a pas été livrée.
abstract final class AppTypography {
  static const FontWeight _regular = FontWeight.w400;
  static const FontWeight _medium = FontWeight.w500;
  static const FontWeight _bold = FontWeight.w700;

  static TextTheme textTheme(Color onSurface) => TextTheme(
    // display 24
    displaySmall: TextStyle(fontSize: 24, height: 1.3, fontWeight: _bold, color: onSurface),
    headlineSmall: TextStyle(fontSize: 24, height: 1.3, fontWeight: _bold, color: onSurface),
    // title 20
    titleLarge: TextStyle(fontSize: 20, height: 1.3, fontWeight: _bold, color: onSurface),
    titleMedium: TextStyle(fontSize: 18, height: 1.3, fontWeight: _medium, color: onSurface),
    titleSmall: TextStyle(fontSize: 16, height: 1.3, fontWeight: _medium, color: onSurface),
    // body 16
    bodyLarge: TextStyle(fontSize: 16, height: 1.5, fontWeight: _regular, color: onSurface),
    bodyMedium: TextStyle(fontSize: 15, height: 1.5, fontWeight: _regular, color: onSurface),
    labelLarge: TextStyle(fontSize: 16, height: 1.2, fontWeight: _medium, color: onSurface),
    // caption 13
    bodySmall: TextStyle(fontSize: 13, height: 1.4, fontWeight: _regular, color: onSurface),
    labelSmall: TextStyle(
      fontSize: 13,
      height: 1.4,
      fontWeight: _medium,
      color: onSurface,
      letterSpacing: 0.2, // léger espacement pour les libellés en capitales
    ),
  );
}
