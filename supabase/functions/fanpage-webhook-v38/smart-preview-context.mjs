// Pure read-only validation of synthetic Meta snapshots for semantic review.
// Does not authorize a live send or retrieve real customer data.
import {ID,COMMENT_ID} from './automation.js';
const fail=reason=>({ok:false,reason});
const id=x=>String(x??'');
export function commentReviewContext({event:e,page,post,comment,parent}={}){
 if(!e||e.channel!=='comment'||!ID.test(page||'')||!ID.test(e.sender||'')||e.sender===page||!COMMENT_ID.test(e.target||'')||!COMMENT_ID.test(e.post||'')||!e.post.startsWith(page+'_'))return fail('invalid_event');
 if(id(post?.id)!==e.post||id(post?.from?.id)!==page||typeof post?.message!=='string'||!post.message.trim())return fail('unverified_post');
 if(id(comment?.id)!==e.target||id(comment?.from?.id)!==e.sender||comment?.message!==e.text||comment?.is_hidden!==false)return fail('changed_or_hidden_comment');
 if(!Array.isArray(comment?.comments?.data)||comment.comments.data.length||comment.comments.paging?.next)return fail('reply_or_paging_unverified');
 const context={ok:true,postText:post.message,contextVerified:true,send:false};
 if(e.parent===e.post){if(comment.parent?.id)return fail('parent_mismatch');return context;}
 if(!COMMENT_ID.test(e.parent||'')||e.parent===e.target||id(comment.parent?.id)!==e.parent||id(parent?.id)!==e.parent||typeof parent?.message!=='string'||!parent.message.trim()||parent?.is_hidden!==false)return fail('parent_unverified');
 // No inference of cross-channel identity. A nested reply needs a separately verified root post relationship.
 if(id(parent.post?.id)!==e.post)return fail('parent_post_unverified');
 return {...context,parentText:parent.message};
}
