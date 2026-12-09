import 'package:flutter/material.dart';
import 'common.dart';

/// Who made the app. Plain selectable text, so the links can be copied on every platform.
class AboutCard extends StatelessWidget {
  const AboutCard({super.key});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Section(
      title: 'About',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Shark Shorts Studio', style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
        const SizedBox(height: 4),
        Text('Made by walshak and Corestreamng.', style: t.textTheme.bodyMedium),
        const SizedBox(height: 8),
        SelectableText('github.com/walshak/shark-shorts-studio\ngithub.com/Corestreamng/shark-shorts-studio', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline)),
      ]),
    );
  }
}
