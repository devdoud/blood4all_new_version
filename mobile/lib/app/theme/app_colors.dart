import 'package:flutter/material.dart';

/// Palette de marque Blood4All (plan §7.3).
///
/// `primary` (rouge sang) est réservé à l'identité et aux actions principales —
/// il ne sert JAMAIS à coder un état sémantique (voir [AppSemanticColors]),
/// pour rester lisible même dans les écrans où plusieurs états cohabitent
/// (ex. tableau de bord banque : stock normal / sous seuil / périmé bientôt).
abstract final class AppColors {
  // Marque
  static const Color primary = Color(0xFFD91F26); // rouge sang — CTA, identité
  static const Color primaryDark = Color(0xFFB0181E); // pressed/dark-on-light
  static const Color secondary = Color(0xFF1C3665); // bleu nuit — bandeaux, en-têtes
  static const Color secondaryLight = Color(0xFF3D5A99); // secondary lisible sur fond sombre

  // Neutres — légèrement teintés vers le bleu de la marque, jamais un gris pur.
  static const Color neutral0 = Color(0xFFFFFFFF);
  static const Color neutral50 = Color(0xFFF7F8FA);
  static const Color neutral100 = Color(0xFFEEF0F4);
  static const Color neutral200 = Color(0xFFDDE0E8);
  static const Color neutral400 = Color(0xFF9AA1B2);
  static const Color neutral600 = Color(0xFF5B6376);
  static const Color neutral800 = Color(0xFF2B3040);
  static const Color neutral900 = Color(0xFF181B24);
  static const Color neutral950 = Color(0xFF10121A);

  // Sémantique — délibérément distincte de `primary` (voir docstring ci-dessus).
  static const Color success = Color(0xFF2E7D32);
  static const Color warning = Color(0xFFED6C02);
  static const Color critical = Color(0xFFC62828);
}
