import 'package:flutter/material.dart';

import '../../app/l10n/app_localizations.dart';
import '../../app/theme/app_spacing.dart';
import '../errors/app_exception.dart';

/// Affichage d'erreur standard : icône, message localisé, bouton de reprise.
///
/// Pour les erreurs provenant du backend, [AppException.message] est déjà en
/// français et affiché tel quel. Pour les erreurs purement client (réseau,
/// délai, inconnue), le message est résolu depuis [AppLocalizations] à
/// partir de [AppException.code].
class AppErrorView extends StatelessWidget {
  const AppErrorView({super.key, required this.error, this.onRetry});

  final AppException error;
  final VoidCallback? onRetry;

  String _resolveMessage(AppLocalizations l10n) {
    if (error.message != null && error.message!.isNotEmpty) return error.message!;
    switch (error.code) {
      case AppException.codeNetwork:
      case AppException.codeTimeout:
        return l10n.errorNetwork;
      case AppException.codeUnauthenticated:
        return l10n.errorSessionExpired;
      default:
        return l10n.errorGenericTitle;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.error_outline, size: 48, color: theme.colorScheme.error),
            const SizedBox(height: AppSpacing.lg),
            Text(_resolveMessage(l10n), style: theme.textTheme.bodyLarge, textAlign: TextAlign.center),
            if (onRetry != null) ...[
              const SizedBox(height: AppSpacing.lg),
              ElevatedButton(onPressed: onRetry, child: Text(l10n.commonRetry)),
            ],
          ],
        ),
      ),
    );
  }
}
