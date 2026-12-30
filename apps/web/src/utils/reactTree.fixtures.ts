import { isValidElement } from "react";
import type { ReactElement, ReactNode } from "react";

type Tree = { elements: ReactElement[]; strings: string[] };

const propsOf = (el: ReactElement) => el.props as Record<string, unknown>;

function walk(root: ReactNode, renderComponents: boolean): Tree {
  const tree: Tree = { elements: [], strings: [] };

  function visit(node: ReactNode) {
    if (typeof node === "string" || typeof node === "number") {
      tree.strings.push(String(node));
    } else if (Array.isArray(node)) {
      node.forEach(visit);
    } else if (isValidElement(node)) {
      if (renderComponents && typeof node.type === "function") {
        visit((node.type as (props: unknown) => ReactNode)(node.props));
        return;
      }
      tree.elements.push(node);
      visit(propsOf(node).children as ReactNode);
    }
  }

  visit(root);
  return tree;
}

/** Every element and piece of text, depth first. Function components stay unrendered. */
export function collectTree(node: ReactNode): Tree {
  return walk(node, false);
}

/** Like `collectTree`, with each function component replaced by what it renders. */
export function collectRenderedTree(node: ReactNode): Tree {
  return walk(node, true);
}

export function flattenElements(node: ReactNode): ReactElement[] {
  return collectTree(node).elements;
}

export function flattenText(node: ReactNode): string {
  return collectTree(node).strings.join("");
}

export function flattenRenderedText(node: ReactNode): string {
  return collectRenderedTree(node).strings.join("");
}

/** `type` is a tag name or a component. */
export function findByType(elements: ReactElement[], type: ReactElement["type"]): ReactElement[] {
  return elements.filter((el) => el.type === type);
}

/** Matches any part of the class string. */
export function findByClass(elements: ReactElement[], classMatch: string): ReactElement[] {
  return elements.filter((el) => {
    const { className } = propsOf(el);
    return typeof className === "string" && className.includes(classMatch);
  });
}

/** Matches the whole class string. */
export function findByExactClass(elements: ReactElement[], className: string): ReactElement[] {
  return elements.filter((el) => propsOf(el).className === className);
}

export function findByProp(elements: ReactElement[], propName: string): ReactElement[] {
  return elements.filter((el) => propName in propsOf(el));
}

export function findButtons(elements: ReactElement[], classMatch: string): ReactElement[] {
  return findByClass(findByType(elements, "button"), classMatch);
}
