import 'package:flutter/material.dart';

import 'l10n/app_localizations.dart';
import 'theme/app_colors.dart';
import 'theme/app_spacing.dart';

/// Écran de démarrage — branding minimal. La logique de session
/// (redirection vers connexion / accueil selon le rôle) arrive au lot M1 ;
/// pour l'instant cet écran est la seule route de l'application.
class SplashScreen extends StatelessWidget {
  const SplashScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Scaffold(
      backgroundColor: AppColors.secondary,
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.xl),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.bloodtype_rounded, size: 64, color: Colors.white),
              const SizedBox(height: AppSpacing.lg),
              Text(
                l10n.appTitle,
                style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: AppSpacing.sm),
              Text(
                l10n.splashTagline,
                style: const TextStyle(color: Colors.white70, fontSize: 15),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: AppSpacing.xl),
              const CircularProgressIndicator(color: Colors.white),
            ],
          ),
        ),
      ),
    );
  }
}
