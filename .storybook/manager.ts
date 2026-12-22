import { addons } from 'storybook/manager-api';
import { create } from 'storybook/theming';

addons.setConfig({
  theme: create({
    base: 'dark',
    brandTitle: 'Groceries · Design System',
    brandUrl: '/',
    colorPrimary: '#9ce6a7',
    colorSecondary: '#9ce6a7',
  }),
});
