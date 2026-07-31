import 'package:flutter/material.dart';

import '../../app/theme/app_spacing.dart';
import '../../app/l10n/app_localizations.dart';

/// Indicateur de chargement plein écran standard — jamais un `CircularProgressIndicator`
/// nu semé dans les écrans (cohérence visuelle, plan §7.3).
class AppLoadingView extends StatelessWidget {
  const AppLoadingView({super.key, this.message});

  final String? message;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const CircularProgressIndicator(),
            const SizedBox(height: AppSpacing.lg),
            Text(
              message ?? l10n.commonLoading,
              style: Theme.of(context).textTheme.bodyMedium,
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }
}
