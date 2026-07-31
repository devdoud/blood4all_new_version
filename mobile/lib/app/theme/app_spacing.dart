/// Grille d'espacement 4 px et rayons (plan §7.3). Toujours utiliser ces
/// constantes plutôt que des valeurs magiques dans les widgets.
abstract final class AppSpacing {
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 24;
  static const double xxl = 32;
  static const double xxxl = 48;
}

abstract final class AppRadius {
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double pill = 999;
}

/// Cible tactile minimale (ENF-UX-03) : 48 dp sur toute zone interactive.
const double kMinTouchTarget = 48;
