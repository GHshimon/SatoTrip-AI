import React, { useEffect } from 'react';
import { Icon, type IconName } from './Icon';

const SITE_TITLE = 'サトリップ｜寄り道から、旅がはじまる。';

interface PageTitleProps {
  title: string;
  icon?: IconName;
  /** 右側の操作 */
  children?: React.ReactNode;
}

export function PageTitle({ title, icon, children }: PageTitleProps) {
  useEffect(() => {
    document.title = `${title}｜サトリップ`;
    return () => { document.title = SITE_TITLE; };
  }, [title]);

  return (
    <div className="mg-title">
      <h1 data-manga-route-title tabIndex={-1}>
        {icon && <Icon name={icon} />}
        <span>{title}</span>
      </h1>
      {children}
    </div>
  );
}
