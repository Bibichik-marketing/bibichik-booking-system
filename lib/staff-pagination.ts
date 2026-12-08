export function paginateStaff<T>(rows:readonly T[],requestedPage:number,pageSize:6|10){
 const totalPages=Math.max(1,Math.ceil(rows.length/pageSize));
 const page=Math.min(totalPages,Math.max(1,Math.floor(requestedPage)||1));
 const offset=(page-1)*pageSize;
 return {page,totalPages,items:rows.slice(offset,offset+pageSize),start:rows.length?offset+1:0,end:Math.min(offset+pageSize,rows.length)};
}
