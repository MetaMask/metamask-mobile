/* eslint-disable import-x/no-nodejs-modules */
import { readFileSync } from 'fs';
import path from 'path';
import ts from 'typescript';
import Routes from '../../../app/constants/navigation/Routes';
import backgroundState from '../../../app/util/test/initial-background-state.json';
import { APP_MODULES, ROUTE_SCREENS } from '../capabilities/state-snapshot';

jest.mock('@metamask/client-mcp-core', () => ({}));

const REPO_ROOT = path.resolve(__dirname, '../../..');

/** Returns the declarations a module exports, by exported name. */
function exportsOf(modulePath: string): Map<string, ts.Node> {
  const source = ts.createSourceFile(
    modulePath,
    readFileSync(path.join(REPO_ROOT, modulePath), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const declarations = new Map<string, ts.Node>();
  source.forEachChild((node) => {
    if (ts.isVariableStatement(node)) {
      node.declarationList.declarations.forEach((declaration) => {
        if (ts.isIdentifier(declaration.name)) {
          declarations.set(declaration.name.text, declaration);
        }
      });
    } else if (ts.isClassDeclaration(node) && node.name) {
      declarations.set(node.name.text, node);
    }
  });
  const exported = new Map<string, ts.Node>();
  source.forEachChild((node) => {
    if (ts.isExportAssignment(node)) {
      exported.set(
        'default',
        ts.isIdentifier(node.expression)
          ? (declarations.get(node.expression.text) ?? node.expression)
          : node.expression,
      );
    } else if (
      ts.isExportDeclaration(node) &&
      node.exportClause &&
      ts.isNamedExports(node.exportClause)
    ) {
      node.exportClause.elements.forEach((specifier) => {
        exported.set(
          specifier.name.text,
          declarations.get((specifier.propertyName ?? specifier.name).text) ??
            specifier,
        );
      });
    }
  });
  return exported;
}

function memberNames(node: ts.Node | undefined): string[] {
  if (node && ts.isObjectLiteralExpression(node)) {
    return node.properties.map((property) => property.name?.getText() ?? '');
  }
  if (node && ts.isClassDeclaration(node)) {
    return node.members
      .filter((member) =>
        ts
          .getModifiers(member as ts.MethodDeclaration)
          ?.some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword),
      )
      .map((member) => member.name?.getText() ?? '');
  }
  return [];
}

describe('app modules read by the mobile state capability', () => {
  it.each([
    [APP_MODULES.engine, 'default', 'context'],
    [APP_MODULES.navigation, 'default', 'getCurrentRoute'],
  ])('%s exports %s with %s', (modulePath, exportName, member) => {
    expect(memberNames(exportsOf(modulePath).get(exportName))).toContain(
      member,
    );
  });

  it('app/store/index.ts exports store', () => {
    expect(exportsOf(APP_MODULES.store).has('store')).toBe(true);
  });

  it('the background state has the fields the read uses', () => {
    expect(backgroundState).toMatchObject({
      KeyringController: { isUnlocked: expect.any(Boolean) },
      AccountsController: {
        internalAccounts: {
          accounts: expect.any(Object),
          selectedAccount: expect.any(String),
        },
      },
      NetworkController: {
        selectedNetworkClientId: expect.any(String),
        networkConfigurationsByChainId: expect.any(Object),
      },
      MultichainNetworkController: {
        isEvmSelected: expect.any(Boolean),
        selectedMultichainNetworkChainId: expect.any(String),
      },
    });
    Object.values(
      backgroundState.NetworkController.networkConfigurationsByChainId,
    ).forEach((config) => {
      expect(config).toMatchObject({
        chainId: expect.any(String),
        name: expect.any(String),
        rpcEndpoints: expect.arrayContaining([
          expect.objectContaining({ networkClientId: expect.any(String) }),
        ]),
      });
    });
  });

  it('every mapped route name is a route of the app', () => {
    const routeNames = new Set<string>();
    const collect = (value: unknown) => {
      if (typeof value === 'string') {
        routeNames.add(value);
      } else if (value && typeof value === 'object') {
        Object.values(value).forEach(collect);
      }
    };
    collect(Routes);
    expect(
      Object.keys(ROUTE_SCREENS).filter((route) => !routeNames.has(route)),
    ).toStrictEqual([]);
  });
});
