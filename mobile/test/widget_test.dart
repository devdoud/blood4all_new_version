import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:blood4all/app/l10n/app_localizations.dart';
import 'package:blood4all/main.dart';

void main() {
  testWidgets('Blood4AllApp affiche l\'écran de démarrage', (WidgetTester tester) async {
    await tester.pumpWidget(const ProviderScope(child: Blood4AllApp()));
    await tester.pump();

    expect(find.byIcon(Icons.bloodtype_rounded), findsOneWidget);
    expect(find.text('Blood4All'), findsOneWidget);
  });

  testWidgets('les délégués de localisation français sont enregistrés', (WidgetTester tester) async {
    await tester.pumpWidget(const ProviderScope(child: Blood4AllApp()));
    await tester.pump();

    final context = tester.element(find.text('Blood4All'));
    final l10n = AppLocalizations.of(context);
    expect(l10n, isNotNull);
    expect(l10n!.appTitle, 'Blood4All');
  });
}
