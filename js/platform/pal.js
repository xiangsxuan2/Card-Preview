/**
 * 平台适配层（PAL）契约。core / ui 不得直接访问 window / tt / localStorage。
 * web 与抖音小游戏各实现一份；平台差异只允许出现在本层。
 */

                                        

                          
                  
                
                 
              
                   
                  
                    
                     
                   
                         
  

                          
                           
            
            
             
  

                             
                                
                                
                              
                                   
  

/**
 * 离屏绘制表面。Web 为 document.createElement('canvas')；
 * 抖音小游戏为 tt.createCanvas()（首次调用之后创建的即离屏画布）。
 * UI 的卡面 / 背景缓存依赖它；缺失时必须能退回直绘。
 */
                       
                
                 
                                                                   
  

                              
                                      
                                            
                                
  

                            
                
                
                    
  

                   
                                  
                              
                                   
                               
                                               
                                   
                                                             
                                                        
                    
                                           
                                  
                                   
                                   
                                          
                                                   
                                             
  


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/platform/pal.ts