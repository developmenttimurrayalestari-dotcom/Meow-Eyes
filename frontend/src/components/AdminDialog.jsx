import React from 'react';
import {DialogContent as BaseDialogContent} from './ui/dialog';

export * from './ui/dialog';

// Admin drafts close through their explicit cancel/save actions.
export const DialogContent=React.forwardRef((props,ref)=><BaseDialogContent {...props} ref={ref} dismissible={false} showCloseButton={false}/>);
DialogContent.displayName='AdminDialogContent';

export function AdminModalBackdrop({children,...props}){
  return <div {...props} data-admin-modal-backdrop="" role="presentation"
    onClick={event=>event.stopPropagation()}
    onKeyDown={event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();}
      else props.onKeyDown?.(event);
    }}>{children}</div>;
}
