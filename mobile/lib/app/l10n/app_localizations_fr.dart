// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for French (`fr`).
class AppLocalizationsFr extends AppLocalizations {
  AppLocalizationsFr([String locale = 'fr']) : super(locale);

  @override
  String get appTitle => 'Blood4All';

  @override
  String get splashTagline => 'Chaque don compte';

  @override
  String get commonRetry => 'Réessayer';

  @override
  String get commonLoading => 'Chargement…';

  @override
  String get errorGenericTitle => 'Une erreur est survenue';

  @override
  String get errorNetwork => 'Vérifiez votre connexion internet et réessayez.';

  @override
  String get errorSessionExpired =>
      'Votre session a expiré. Veuillez vous reconnecter.';

  @override
  String get emptyGenericMessage => 'Rien à afficher pour le moment.';
}
